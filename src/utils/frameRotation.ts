// Kartenscanner, Live-Kamera (#169): gleicht aus, dass das iPhone als Kamera
// sein Bild je nach Haltung selbst dreht (flach gehalten springt es zwischen
// den Richtungen). Verglichen werden kleine, quadratische Graustufenbilder:
// Springt das Bild plötzlich und passt das neue, um 90°/180°/270° gedreht,
// viel besser zum vorigen, war es eine Drehung – und die wird zurückgedreht.
//
// Quadratisch, weil das Kamerabild beim Drehen Breite und Höhe tauscht; auf
// ein Quadrat skaliert entspricht das genau einer Drehung des Quadrats.

import { frameContrast, frameDifference, type GrayFrame } from './autoCapture';

export type QuarterTurns = 0 | 1 | 2 | 3;

/** Quadratisches Bild (size × size) um `turns` Vierteldrehungen im Uhrzeigersinn drehen. */
export const rotateSquare = (frame: GrayFrame, size: number, turns: number): GrayFrame => {
  const t = (((turns % 4) + 4) % 4) as QuarterTurns;
  if (t === 0) return frame;
  const out = new Uint8Array(frame.length);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const v = frame[y * size + x];
      // Zielposition nach t Vierteldrehungen im Uhrzeigersinn.
      const [nx, ny] = t === 1 ? [size - 1 - y, x] : t === 2 ? [size - 1 - x, size - 1 - y] : [y, size - 1 - x];
      out[ny * size + nx] = v;
    }
  }
  return out;
};

/** Mittlere Abweichung ohne Helligkeitsunterschied: Beim Umschalten belichtet das iPhone oft neu. */
const shapeDifference = (a: GrayFrame, b: GrayFrame) => {
  if (a.length !== b.length || a.length === 0) return 255;
  let offset = 0;
  for (let i = 0; i < a.length; i++) offset += a[i] - b[i];
  offset /= a.length;
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i] - offset);
  return sum / a.length;
};

export interface RotationTracker {
  /**
   * Nächstes ungedrehtes Bild und ob es hochkant geliefert wurde. Liefert die
   * Vierteldrehungen, mit denen das Bild in der bisherigen Lage bleibt.
   */
  feed: (raw: GrayFrame, portrait: boolean, turns: number) => QuarterTurns;
  /** Bisherige Lage vergessen (von Hand gedreht, Kamera gewechselt). */
  reset: () => void;
}

/**
 * Verfolgt die Lage über mehrere Bilder. Verglichen wird mit dem letzten
 * RUHIGEN Bild statt mit dem direkt vorigen – zwischen zwei Lagen liefert das
 * iPhone oft schwarze oder verwischte Bilder, und die würden sonst zum neuen
 * Maßstab. Entschieden wird erst, wenn das Bild wieder ruhig ist.
 *
 * Tauscht die Kamera Breite und Höhe, hat sie sicher um 90° gedreht: Dann wird
 * immer korrigiert, auch wenn sich die Karte dabei verschoben hat.
 */
export const createRotationTracker = (size: number, stillThreshold = 4): RotationTracker => {
  let anchor: { sample: GrayFrame; portrait: boolean } | null = null;
  let previous: { raw: GrayFrame; portrait: boolean } | null = null;

  return {
    feed(raw, portrait, turns) {
      const current = (((turns % 4) + 4) % 4) as QuarterTurns;
      const still =
        previous !== null && previous.portrait === portrait && frameDifference(raw, previous.raw) <= stillThreshold;
      previous = { raw, portrait };
      // Leere (schwarze) Bilder sagen nichts über die Lage.
      if (!still || frameContrast(raw) < 8) return current;

      let next = current;
      const sample = rotateSquare(raw, size, current);
      if (anchor) {
        const reference = anchor.sample;
        const diff = (t: number) => shapeDifference(rotateSquare(sample, size, t), reference);
        if (anchor.portrait !== portrait) {
          next = ((current + (diff(1) <= diff(3) ? 1 : 3)) % 4) as QuarterTurns;
        } else {
          const unrotated = diff(0);
          const half = diff(2);
          if (unrotated >= 18 && half <= 12 && half <= unrotated * 0.5) next = ((current + 2) % 4) as QuarterTurns;
        }
      }
      anchor = { sample: rotateSquare(raw, size, next), portrait };
      return next;
    },
    reset() {
      anchor = null;
      previous = null;
    },
  };
};
