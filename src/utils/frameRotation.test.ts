import { describe, expect, it } from 'vitest';
import { createRotationTracker, rotateSquare } from './frameRotation';

const SIZE = 48;
// Unsymmetrisches Motiv: helles „L“ auf dunklem Grund, wie eine Karte mit Text unten links.
const scene = (shift = 0) => {
  const f = new Uint8Array(SIZE * SIZE).fill(30);
  for (let y = 6; y < 42; y++) for (let x = 12 + shift; x < 20 + shift; x++) f[y * SIZE + x] = 220;
  for (let y = 34; y < 42; y++) for (let x = 12 + shift; x < 36 + shift; x++) f[y * SIZE + x] = 220;
  return f;
};

describe('rotateSquare', () => {
  it('dreht im Uhrzeigersinn: oben links wandert nach oben rechts', () => {
    const f = new Uint8Array(4).fill(0);
    f[0] = 9; // (0,0)
    expect([...rotateSquare(f, 2, 1)]).toEqual([0, 9, 0, 0]);
    expect([...rotateSquare(f, 2, 2)]).toEqual([0, 0, 0, 9]);
    expect([...rotateSquare(f, 2, 3)]).toEqual([0, 0, 9, 0]);
  });

  it('ergibt nach vier Vierteldrehungen wieder das Bild', () => {
    const f = scene();
    expect(rotateSquare(rotateSquare(f, SIZE, 1), SIZE, 3)).toEqual(f);
    expect(rotateSquare(rotateSquare(f, SIZE, 2), SIZE, 2)).toEqual(f);
  });
});

describe('createRotationTracker', () => {
  const black = new Uint8Array(SIZE * SIZE);
  /** Speist die Bilder nacheinander ein und liefert die Drehung am Ende. */
  const run = (frames: [Uint8Array, boolean][], turns = 0) => {
    const tracker = createRotationTracker(SIZE);
    return frames.reduce((t, [raw, portrait]) => tracker.feed(raw, portrait, t), turns);
  };
  const upright: [Uint8Array, boolean] = [scene(), true];
  const left: [Uint8Array, boolean] = [rotateSquare(scene(), SIZE, 3), false];
  const right: [Uint8Array, boolean] = [rotateSquare(scene(), SIZE, 1), false];
  const flipped: [Uint8Array, boolean] = [rotateSquare(scene(), SIZE, 2), true];

  it('gleicht Drehungen in alle Richtungen aus', () => {
    expect(run([upright, upright, left, left])).toBe(1);
    expect(run([upright, upright, right, right])).toBe(3);
    expect(run([upright, upright, flipped, flipped])).toBe(2);
  });

  it('kehrt zurück, wenn das iPhone wieder zurückdreht', () => {
    expect(run([upright, upright, left, left, upright, upright])).toBe(0);
  });

  it('verpasst die Drehung nicht, wenn dazwischen schwarze oder verwischte Bilder kommen', () => {
    const blurred = scene().map((v) => Math.round(v / 2 + 60));
    expect(run([upright, upright, [black, true], [black, true], [blurred, false], left, left])).toBe(1);
  });

  it('verträgt eine andere Belichtung nach der Drehung', () => {
    const brighter = left[0].map((v) => Math.min(255, v + 30));
    expect(run([upright, upright, [brighter, false], [brighter, false]])).toBe(1);
  });

  it('korrigiert auch, wenn die Karte dabei verrutscht ist', () => {
    const moved = rotateSquare(scene(8), SIZE, 3);
    expect(run([upright, upright, [moved, false], [moved, false]])).toBe(1);
  });

  it('dreht bei ruhigem Bild, kleiner Bewegung oder anderer Karte nicht', () => {
    const other = scene().map((v, i) => ((i % SIZE) % 8 < 4 ? 200 : v));
    expect(run([upright, upright, upright])).toBe(0);
    expect(run([upright, upright, [scene(1), true], [scene(1), true]])).toBe(0);
    expect(run([upright, upright, [other, true], [other, true]])).toBe(0);
  });
});
