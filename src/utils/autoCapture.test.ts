import { describe, expect, it } from 'vitest';
import { blockDifference, createAutoCapture as create, frameContrast, frameDifference, toGray } from './autoCapture';

const SIZE = 64 * 48;
const createAutoCapture = () => create({ width: 64 });
const flat = (value: number) => new Uint8Array(SIZE).fill(value);
// „Karte“: helles Rechteck auf dunklem Grund, verschiebbar.
const card = (offset = 0, bright = 220) => {
  const f = flat(30);
  for (let y = 10; y < 38; y++) for (let x = 20 + offset; x < 40 + offset; x++) f[y * 64 + x] = bright;
  return f;
};
const feedAll = (frames: Uint8Array[]) => {
  const auto = createAutoCapture();
  return frames.map((f) => auto.feed(f));
};

describe('Hilfsfunktionen', () => {
  it('rechnet RGBA in Graustufen um', () => {
    expect([...toGray([255, 255, 255, 255, 0, 0, 0, 255, 255, 0, 0, 255])]).toEqual([255, 0, 76]);
  });

  it('misst Abweichung und Kontrast', () => {
    expect(frameDifference(flat(10), flat(20))).toBe(10);
    expect(frameDifference(flat(10), new Uint8Array(3))).toBe(255);
    expect(frameContrast(flat(100))).toBe(0);
    expect(frameContrast(card())).toBeGreaterThan(50);
  });
});

describe('remap', () => {
  it('löst nach dem Drehen des Bilds nicht noch einmal für dieselbe Karte aus', () => {
    const mirror = (f: Uint8Array) => f.map((_, i) => f[f.length - 1 - i]);
    const shot = card(15);
    const run = (remap: boolean) => {
      const auto = createAutoCapture();
      const first = Array.from({ length: 6 }, () => auto.feed(shot)).filter(Boolean).length;
      if (remap) auto.remap(mirror);
      return [first, Array.from({ length: 8 }, () => auto.feed(mirror(shot))).filter(Boolean).length];
    };
    expect(run(true)).toEqual([1, 0]);
    expect(run(false)).toEqual([1, 1]);
  });
});

// Schale wie auf Andys Tisch: Die Karte füllt nur einen kleinen Teil des Bilds.
const tray = (motif: number, shift = 0) => {
  const f = new Uint8Array(SIZE);
  for (let y = 0; y < 48; y++) for (let x = 0; x < 64; x++) f[y * 64 + x] = 90 + (x > 48 ? 60 : 0) + (y < 10 ? 40 : 0);
  for (let y = 16; y < 36; y++)
    for (let x = 22 + shift; x < 36 + shift; x++) f[y * 64 + x] = y < 26 ? 40 + ((x * 7 + y * motif * 13) % 60) : 90 + motif * 4;
  return f;
};
const repeat = (f: Uint8Array, n: number) => Array.from({ length: n }, () => f);

describe('kleine Karte in der Schale', () => {
  it('erkennt den Wechsel am stärksten Bildbereich, obwohl sich das ganze Bild kaum ändert', () => {
    expect(frameDifference(tray(1), tray(5))).toBeLessThan(12);
    expect(blockDifference(tray(1), tray(5), 64)).toBeGreaterThanOrEqual(16);
    const auto = createAutoCapture();
    const shots = (frames: Uint8Array[]) => frames.map((f) => auto.feed(f)).filter(Boolean).length;
    expect(shots(repeat(tray(1), 10))).toBe(1);
    expect(shots(repeat(tray(5), 10))).toBe(1);
  });

  it('löst bei etwas anderem Licht nicht noch einmal aus', () => {
    const auto = createAutoCapture();
    const shots = (frames: Uint8Array[]) => frames.map((f) => auto.feed(f)).filter(Boolean).length;
    expect(shots(repeat(tray(1), 8))).toBe(1);
    expect(shots(repeat(tray(1).map((v) => v + 10), 8))).toBe(0);
  });

  it('versucht es nach einer unlesbaren Aufnahme höchstens zweimal erneut', () => {
    const auto = createAutoCapture();
    let shots = 0;
    for (let i = 0; i < 80; i++) {
      if (auto.feed(tray(1))) {
        shots++;
        auto.retry();
      }
    }
    expect(shots).toBe(3);
    // Neue Karte: wieder von vorn.
    expect(repeat(tray(5), 10).map((f) => auto.feed(f)).filter(Boolean)).toHaveLength(1);
  });

  it('löst nach einer Aufnahme von Hand nicht noch einmal für dieselbe Karte aus', () => {
    const auto = createAutoCapture();
    auto.feed(tray(1));
    auto.captured();
    expect(repeat(tray(1), 10).some((f) => auto.feed(f))).toBe(false);
  });
});

describe('createAutoCapture', () => {
  it('löst aus, sobald die Karte einige Bilder lang ruhig liegt', () => {
    const results = feedAll([card(0), card(4), card(8), card(8), card(8), card(8), card(8)]);
    expect(results.indexOf(true)).toBe(6);
  });

  it('löst bei derselben Karte kein zweites Mal aus, bei einer neuen schon', () => {
    const auto = createAutoCapture();
    const run = (frames: Uint8Array[]) => frames.map((f) => auto.feed(f)).filter(Boolean).length;
    expect(run(Array.from({ length: 6 }, () => card(0)))).toBe(1);
    expect(run(Array.from({ length: 10 }, () => card(0)))).toBe(0);
    // Karte gewechselt: kurz Bewegung, dann eine andere Karte an anderer Stelle.
    expect(run([card(6, 120), card(12, 160), ...Array.from({ length: 6 }, () => card(14, 160))])).toBe(1);
  });

  it('löst bei leerem Bild nicht aus', () => {
    expect(feedAll(Array.from({ length: 8 }, () => flat(40))).some(Boolean)).toBe(false);
  });

  it('wartet, solange sich das Bild bewegt', () => {
    expect(feedAll(Array.from({ length: 12 }, (_, i) => card(i % 2 === 0 ? 0 : 10))).some(Boolean)).toBe(false);
  });

  it('beginnt nach reset von vorn', () => {
    const auto = createAutoCapture();
    const still = Array.from({ length: 5 }, () => card(0));
    expect(still.map((f) => auto.feed(f)).filter(Boolean)).toHaveLength(1);
    auto.reset();
    expect(still.map((f) => auto.feed(f)).filter(Boolean)).toHaveLength(1);
  });
});

// Karte mit Motiv, gesehen von einer Kamera, die um (dx, dy) Pixel verrutscht ist.
const held = (motif: number, dx: number, dy: number) => {
  const f = new Uint8Array(48 * 48);
  for (let y = 0; y < 48; y++) {
    for (let x = 0; x < 48; x++) {
      const [u, v] = [x + dx, y + dy];
      const onCard = u >= 6 && u < 42 && v >= 5 && v < 43;
      f[y * 48 + x] = onCard ? 120 + 90 * Math.sin((u * (motif + 2)) / 9) * Math.cos((v * (motif + 1)) / 7) : 40;
    }
  }
  return f;
};
const WOBBLE = [[0, 0], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]];
const wobble = (motif: number, n: number) =>
  Array.from({ length: n }, (_, i) => held(motif, WOBBLE[i % 8][0], WOBBLE[i % 8][1]));

describe('Kamera in der Hand', () => {
  const shots = (auto: ReturnType<typeof create>, frames: Uint8Array[]) => frames.filter((f) => auto.feed(f)).length;

  it('löst trotz Wackeln aus, wo der Ständer-Modus ewig wartet', () => {
    expect(shots(create({ width: 48 }), wobble(1, 40))).toBe(0);
    expect(shots(create({ width: 48, handheld: true }), wobble(1, 40))).toBe(1);
  });

  it('erkennt die nächste Karte, liest dieselbe aber nicht erneut', () => {
    const auto = create({ width: 48, handheld: true });
    expect(shots(auto, wobble(1, 20))).toBe(1);
    expect(shots(auto, wobble(3, 20))).toBe(1);
    expect(shots(auto, wobble(3, 20))).toBe(0);
  });

  it('wartet, solange das Handy unterwegs ist', () => {
    const moving = Array.from({ length: 12 }, (_, i) => held(1, (i % 2) * 5, 0));
    expect(shots(create({ width: 48, handheld: true }), moving)).toBe(0);
  });
});
