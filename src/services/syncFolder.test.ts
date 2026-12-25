// @vitest-environment node
import { createRequire } from 'node:module';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const sync = createRequire(import.meta.url)('../../public/syncFolder.js');

const ref = (name: string) => `cdx-image://local/${name}`;

describe('Gemeinsamer Ordner am Mac/PC', () => {
  let base: string;
  let root: string;
  let mac: string;
  let phone: string;
  beforeEach(async () => {
    base = mkdtempSync(join(tmpdir(), 'cdx-sync-'));
    root = sync.syncRoot(base);
    mac = join(base, 'mac');
    phone = join(base, 'phone');
    mkdirSync(mac);
    await sync.prepare(root);
  });
  afterEach(() => rmSync(base, { recursive: true, force: true }));

  it('landet im selben Ordner, egal ob er selbst oder der darüber gewählt wird', () => {
    expect(sync.syncRoot(root)).toBe(root);
  });

  it('nennt iCloud Drive beim Namen, andere Orte mit ihrem Pfad', () => {
    const icloud = join('/Users/x', 'Library', 'Mobile Documents', 'com~apple~CloudDocs');
    expect(sync.displayName(join(icloud, 'CollectODex-Abgleich'), '/Users/x')).toBe('iCloud Drive / CollectODex-Abgleich');
    expect(sync.displayName(root, '/Users/x')).toBe(root);
  });

  it('schreibt und liest Gerätedateien, fremde Dateien bleiben unbeachtet', async () => {
    writeFileSync(join(root, 'Urlaub.json'), '{}');
    await sync.writeFile(root, 'geraet-a1.json', '{"x":"Glurak ß"}');
    expect((await sync.listFiles(root)).map((f: { name: string }) => f.name)).toEqual(['geraet-a1.json']);
    expect(await sync.readFile(root, 'geraet-a1.json')).toBe('{"x":"Glurak ß"}');
    expect(await sync.readFile(root, 'geraet-b2.json')).toBeNull();
    expect(readdirSync(root).some((n) => n.endsWith('.tmp'))).toBe(false);
  });

  it('lehnt Pfade und fremde Namen ab', async () => {
    await expect(sync.readFile(root, '../geheim.json')).rejects.toThrow('Unzulässig');
    await expect(sync.writeFile(root, 'geraet-../x.json', '{}')).rejects.toThrow('Unzulässig');
  });

  it('meldet einen fehlenden Ordner, statt ihn neu anzulegen', async () => {
    rmSync(root, { recursive: true });
    await expect(sync.listFiles(root)).rejects.toThrow();
    await expect(sync.writeFile(root, 'geraet-a1.json', '{}')).rejects.toThrow();
    await expect(sync.pushImages(root, mac, [ref('a.webp')])).rejects.toThrow();
  });

  it('erkennt noch nicht geladene iCloud-Dateien als vorhanden, aber unlesbar', async () => {
    writeFileSync(join(root, '.geraet-a1.json.icloud'), 'x');
    expect((await sync.listFiles(root)).map((f: { name: string }) => f.name)).toEqual(['geraet-a1.json']);
    expect(await sync.readFile(root, 'geraet-a1.json')).toBeNull();
  });

  it('überträgt Bilder unverändert und jedes nur einmal', async () => {
    writeFileSync(join(mac, 'a.webp'), Buffer.from([1, 2, 3]));
    const refs = [ref('a.webp'), ref('weg.webp'), 'https://fremd/b.png', ref('../c.webp')];
    expect(await sync.pushImages(root, mac, refs)).toEqual({ copied: 1, failed: 0 });
    expect(await sync.pushImages(root, mac, refs)).toEqual({ copied: 0, failed: 0 });
    expect(await sync.pullImages(root, phone, refs.slice(0, 2))).toEqual({ copied: 1, missing: [ref('weg.webp')] });
    expect(readFileSync(join(phone, 'a.webp'))).toEqual(Buffer.from([1, 2, 3]));
    expect(await sync.pullImages(root, phone, [ref('a.webp')])).toEqual({ copied: 0, missing: [] });
  });
});
