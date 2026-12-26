// @vitest-environment node
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { describe, expect, it, vi } from 'vitest';

// Modul des Hauptprozesses (CommonJS in public/), ohne Electron-Abhängigkeit.
const require = createRequire(import.meta.url);
const cardOcr = require('../../public/cardOcr.js');

describe('binaryPath', () => {
  it('liegt in der gepackten App unter Resources/bin, sonst unter native/bin', () => {
    expect(cardOcr.binaryPath({ isPackaged: true, resourcesPath: '/App/Contents/Resources', appRoot: '/x', platform: 'darwin' })).toBe(
      path.join('/App/Contents/Resources', 'bin', 'card-ocr')
    );
    expect(cardOcr.binaryPath({ isPackaged: false, resourcesPath: '/r', appRoot: '/projekt', platform: 'darwin' })).toBe(
      path.join('/projekt', 'native', 'bin', 'card-ocr')
    );
  });

  it('nimmt unter Windows das eigene Programm', () => {
    expect(cardOcr.binaryPath({ isPackaged: true, resourcesPath: '/App/resources', appRoot: '/x', platform: 'win32' })).toBe(
      path.join('/App/resources', 'bin', 'win-ocr', 'main.js')
    );
  });

  it('gibt es nur auf Mac und Windows', () => {
    expect(cardOcr.isAvailable(__filename, 'darwin')).toBe(true);
    expect(cardOcr.isAvailable(__filename, 'win32')).toBe(true);
    expect(cardOcr.isAvailable(__filename, 'linux')).toBe(false);
    expect(cardOcr.isAvailable('/gibt/es/nicht', 'darwin')).toBe(false);
    expect(cardOcr.isAvailable('/gibt/es/nicht', 'win32')).toBe(false);
    const linux = cardOcr.binaryPath({ isPackaged: true, resourcesPath: '/r', appRoot: '/x', platform: 'linux' });
    expect(linux).toBeNull();
    expect(cardOcr.isAvailable(linux, 'linux')).toBe(false);
  });
});

describe('workerOptions', () => {
  it('startet auf dem Mac das Programm selbst', () => {
    expect(cardOcr.workerOptions('/bin/card-ocr', 'darwin')).toEqual({});
  });

  it('lässt unter Windows Electron das Skript als reines Node ausführen', () => {
    const { command, args, env } = cardOcr.workerOptions('C:/r/main.js', 'win32', 'C:/CollectODex.exe');
    expect(command).toBe('C:/CollectODex.exe');
    expect(args).toEqual(['C:/r/main.js', '--serve']);
    expect(env.ELECTRON_RUN_AS_NODE).toBe('1');
  });
});

describe('recognizePixels (Windows)', () => {
  /** Nachgebautes nativeImage: merkt sich nur die Größe. */
  const fakeImages = (width: number, height: number) => {
    const image = (w: number, h: number): object => ({
      isEmpty: () => w === 0,
      getSize: () => ({ width: w, height: h }),
      resize: (to: { width?: number; height?: number }) => {
        const k = to.width ? to.width / w : (to.height ?? h) / h;
        return image(Math.round(w * k), Math.round(h * k));
      },
      toBitmap: () => Buffer.alloc(w * h * 4, 7),
      toJPEG: () => Buffer.from('jpeg'),
    });
    return { createFromBuffer: () => image(width, height), createFromBitmap: (_: Buffer, s: { width: number; height: number }) => image(s.width, s.height) };
  };
  const photo = 'data:image/jpeg;base64,YQ==';

  it('übergibt rohe Pixel mit ihrer Größe, liefert die Vorschau und räumt auf', async () => {
    let folder = '';
    const run = vi.fn(async (file: string, preview: string, _lang: unknown, size: { width: number; height: number }) => {
      folder = path.dirname(file);
      expect(fs.readFileSync(file).length).toBe(size.width * size.height * 4);
      fs.writeFileSync(preview, Buffer.alloc(2 * 3 * 4));
      return { width: 9, height: 9, cardDetected: true, turn: 2, lines: [{ text: 'Glumanda' }], previewWidth: 2, previewHeight: 3 };
    });
    const out = await cardOcr.recognizePixels(run, photo, 'ja', fakeImages(30, 40));
    expect(run.mock.calls[0].slice(2)).toEqual(['ja', { width: 30, height: 40 }]);
    expect(out).toMatchObject({ cardDetected: true, turn: 2, preview: `data:image/jpeg;base64,${Buffer.from('jpeg').toString('base64')}` });
    expect(out).not.toHaveProperty('previewWidth');
    expect(fs.existsSync(folder)).toBe(false);
  });

  it('verkleinert sehr große Fotos', async () => {
    const run = vi.fn(async () => ({ lines: [] }));
    const out = await cardOcr.recognizePixels(run, photo, 'de', fakeImages(6000, 100));
    expect((run.mock.calls[0] as unknown[])[3]).toEqual({ width: 3000, height: 50 });
    expect(out.preview).toBeNull();
  });

  it('meldet ein Format, das Electron nicht öffnen kann', async () => {
    const run = vi.fn();
    await expect(cardOcr.recognizePixels(run, photo, 'de', fakeImages(0, 0))).rejects.toThrow(/JPEG oder PNG/);
    expect(run).not.toHaveBeenCalled();
  });
});

describe('decodeImage', () => {
  it('nimmt Bilder als Data-URL an', () => {
    const { ext, data } = cardOcr.decodeImage(`data:image/jpeg;base64,${Buffer.from('abc').toString('base64')}`);
    expect(ext).toBe('jpg');
    expect(data.toString()).toBe('abc');
    expect(cardOcr.decodeImage('data:image/HEIC;base64,YQ==').ext).toBe('heic');
  });

  it.each([
    undefined,
    42,
    'data:text/html;base64,PGI+',
    'data:image/svg+xml;base64,PHN2Zz4=',
    'file:///etc/passwd',
    'data:image/png;base64,',
  ])('lehnt %s ab', (value) => {
    expect(() => cardOcr.decodeImage(value)).toThrow();
  });

  it('lehnt zu große Bilder ab', () => {
    const huge = 'data:image/png;base64,' + 'A'.repeat(cardOcr.MAX_DATA_URL_LENGTH);
    expect(() => cardOcr.decodeImage(huge)).toThrow(/zu groß/);
  });
});

describe('parseOutput', () => {
  it('behält nur die erwarteten Felder', () => {
    const out = cardOcr.parseOutput(
      JSON.stringify({
        width: 600,
        height: 825,
        cardDetected: true,
        lines: [
          { text: 'SVI DE', confidence: 0.5, pass: 'bottom', x: 0.05, y: 0.94, w: 0.1, h: 0.01, extra: 'weg' },
          { text: 7 },
          null,
          { text: 'Riesenzahn ex', pass: 'seltsam', x: 'a' },
        ],
      })
    );
    expect(out).toEqual({
      width: 600,
      height: 825,
      cardDetected: true,
      lines: [
        { text: 'SVI DE', confidence: 0.5, pass: 'bottom', x: 0.05, y: 0.94, w: 0.1, h: 0.01 },
        { text: 'Riesenzahn ex', confidence: 0, pass: 'full', x: 0, y: 0, w: 0, h: 0 },
      ],
    });
  });
});

describe('parseOutput: Lage der Karte', () => {
  it('reicht nur gültige Vierteldrehungen durch', () => {
    const turn = (value: unknown) => cardOcr.parseOutput({ lines: [], turn: value }).turn;
    expect([0, 1, 2, 3].map(turn)).toEqual([0, 1, 2, 3]);
    expect([4, -1, '1', null, undefined].map(turn)).toEqual([undefined, undefined, undefined, undefined, undefined]);
  });
});

describe('createWorker', () => {
  /** Nachgebautes Hilfsprogramm: antwortet auf Aufträge über `reply`. */
  const fakeProgram = (reply: (job: { image: string }) => object | null, { ready = true } = {}) => {
    const started: Array<{ kill: ReturnType<typeof vi.fn>; exit: () => void }> = [];
    const spawnFn = vi.fn(() => {
      const child = Object.assign(new EventEmitter(), {
        stdin: new PassThrough(),
        stdout: new PassThrough(),
        stderr: new PassThrough(),
        kill: vi.fn(),
      });
      child.stdin.on('data', (chunk: Buffer) => {
        for (const line of chunk.toString().split('\n').filter(Boolean)) {
          const answer = reply(JSON.parse(line));
          if (answer) child.stdout.write(`${JSON.stringify(answer)}\n`);
        }
      });
      if (ready) setTimeout(() => child.stdout.write('{"ready":true}\n'), 5);
      started.push({ kill: child.kill, exit: () => child.emit('exit', 1) });
      return child;
    });
    return { spawnFn, started };
  };

  it('startet einmal und beantwortet Aufträge nacheinander', async () => {
    const { spawnFn } = fakeProgram((job) => ({ width: 1, height: 1, lines: [{ text: job.image }] }));
    const worker = cardOcr.createWorker('/bin/card-ocr', { spawnFn });
    worker.warmUp();
    const [a, b] = await Promise.all([worker.run('/a.jpg', '/p.jpg'), worker.run('/b.jpg', '/p.jpg')]);
    expect(a.lines[0].text).toBe('/a.jpg');
    expect(b.lines[0].text).toBe('/b.jpg');
    expect(spawnFn).toHaveBeenCalledTimes(1);
    expect(spawnFn).toHaveBeenCalledWith('/bin/card-ocr', ['--serve'], expect.anything());
    worker.stop();
  });

  it('meldet Fehler des Programms und läuft weiter', async () => {
    const { spawnFn } = fakeProgram((job) => (job.image === '/kaputt.jpg' ? { error: 'Bild nicht lesbar' } : { lines: [] }));
    const worker = cardOcr.createWorker('/bin/card-ocr', { spawnFn });
    await expect(worker.run('/kaputt.jpg')).rejects.toThrow('Bild nicht lesbar');
    await expect(worker.run('/gut.jpg')).resolves.toEqual({ lines: [] });
    expect(spawnFn).toHaveBeenCalledTimes(1);
    worker.stop();
  });

  it('startet nach einem Fehler der Texterkennung neu und liest das Foto noch einmal', async () => {
    // macOS hat das übersetzte Modell gelöscht: Der laufende Prozess bleibt kaputt, ein neuer liest wieder.
    const failure = { error: 'Texterkennung fehlgeschlagen: e5rtError("… call failed", 13)' };
    const { spawnFn, started } = fakeProgram(() => (spawnFn.mock.calls.length === 1 ? failure : { lines: [] }));
    const worker = cardOcr.createWorker('/bin/card-ocr', { spawnFn });
    const [a, b] = await Promise.all([worker.run('/a.jpg'), worker.run('/b.jpg')]);
    expect([a, b]).toEqual([{ lines: [] }, { lines: [] }]);
    expect(started[0].kill).toHaveBeenCalled();
    expect(spawnFn).toHaveBeenCalledTimes(2);
    worker.stop();
  });

  it('versucht es nur einmal neu und meldet dann einen verständlichen Fehler', async () => {
    const { spawnFn, started } = fakeProgram(() => ({ error: 'Texterkennung fehlgeschlagen: e5rtError("…", 13)' }));
    const worker = cardOcr.createWorker('/bin/card-ocr', { spawnFn });
    await expect(worker.run('/a.jpg')).rejects.toThrow(/noch einmal scannen.*e5rtError/);
    expect(spawnFn).toHaveBeenCalledTimes(2);
    expect(started[1].kill).toHaveBeenCalled();
  });

  it('startet neu, wenn das Programm hängt oder abstürzt', async () => {
    let hang = true;
    const { spawnFn, started } = fakeProgram(() => (hang ? null : { lines: [] }));
    const worker = cardOcr.createWorker('/bin/card-ocr', { spawnFn, jobMs: 30 });
    await expect(worker.run('/a.jpg')).rejects.toThrow(/antwortet nicht/);
    expect(started[0].kill).toHaveBeenCalled();
    hang = false;
    await expect(worker.run('/a.jpg')).resolves.toEqual({ lines: [] });
    expect(spawnFn).toHaveBeenCalledTimes(2);

    // Absturz während des Wartens: Fehler, danach wieder neu.
    hang = true;
    const pending = worker.run('/b.jpg');
    await new Promise((r) => setTimeout(r, 10));
    started[1].exit();
    await expect(pending).rejects.toThrow(/beendet/);
    hang = false;
    await expect(worker.run('/c.jpg')).resolves.toEqual({ lines: [] });
    expect(spawnFn).toHaveBeenCalledTimes(3);
    worker.stop();
  });

  it('gibt auf, wenn das Programm nie bereit wird', async () => {
    const { spawnFn, started } = fakeProgram(() => ({ lines: [] }), { ready: false });
    const worker = cardOcr.createWorker('/bin/card-ocr', { spawnFn, readyMs: 30 });
    await expect(worker.run('/a.jpg')).rejects.toThrow(/startet nicht/);
    expect(started[0].kill).toHaveBeenCalled();
  });

  it('beendet das Programm nach einer Pause ohne Scan', async () => {
    const { spawnFn, started } = fakeProgram(() => ({ lines: [] }));
    const worker = cardOcr.createWorker('/bin/card-ocr', { spawnFn, idleMs: 30 });
    await worker.run('/a.jpg');
    await new Promise((r) => setTimeout(r, 60));
    expect(started[0].kill).toHaveBeenCalled();
    await worker.run('/b.jpg');
    expect(spawnFn).toHaveBeenCalledTimes(2);
    worker.stop();
  });
});
