// Kartenscanner, Live-Kamera (#169): entscheidet anhand kleiner Graustufen-
// Bilder des Kamerabilds, wann ausgelöst wird.
//
// Ausgelöst wird, wenn
// - das Bild einige Takte lang ruhig ist (Karte liegt still, Hand ist weg),
// - überhaupt etwas zu sehen ist (genug Kontrast, kein leeres Bild) und
// - sich seit der letzten Aufnahme ein Bildbereich deutlich verändert hat (neue
//   Karte). Bereichsweise, weil die Karte in einer Schale nur einen kleinen Teil
//   des Bilds füllt: Im Mittel ändert ein Wechsel dort fast nichts.
// War eine Aufnahme unlesbar (Kamera stellt noch scharf), gibt es weitere Versuche.
// Ohne Abhängigkeit vom Browser, damit es testbar bleibt und später auch in
// einer mobilen App laufen kann (#173).

/** Graustufenbild in fester, kleiner Größe (z. B. 64 × 48), ein Byte je Pixel. */
export type GrayFrame = Uint8Array;

/** RGBA-Pixel (z. B. aus einem Canvas) in Graustufen umrechnen. */
export const toGray = (rgba: ArrayLike<number>): GrayFrame => {
  const gray = new Uint8Array(Math.floor(rgba.length / 4));
  for (let i = 0; i < gray.length; i++) {
    const o = i * 4;
    gray[i] = (rgba[o] * 77 + rgba[o + 1] * 150 + rgba[o + 2] * 29) >> 8;
  }
  return gray;
};

/** Mittlere absolute Abweichung zweier gleich großer Bilder (0 … 255). */
export const frameDifference = (a: GrayFrame, b: GrayFrame) => {
  if (a.length !== b.length || a.length === 0) return 255;
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]);
  return sum / a.length;
};

const BLOCK = 8;
/** Abweichung des am stärksten veränderten Bereichs (8 × 8 Pixel); `width` ist die Bildbreite. */
export const blockDifference = (a: GrayFrame, b: GrayFrame, width: number) => {
  if (a.length !== b.length || a.length === 0) return 255;
  const height = a.length / width;
  let max = 0;
  for (let top = 0; top + BLOCK <= height; top += BLOCK) {
    for (let left = 0; left + BLOCK <= width; left += BLOCK) {
      let sum = 0;
      for (let y = top; y < top + BLOCK; y++)
        for (let x = left; x < left + BLOCK; x++) sum += Math.abs(a[y * width + x] - b[y * width + x]);
      max = Math.max(max, sum / (BLOCK * BLOCK));
    }
  }
  return max;
};

/** Standardabweichung der Helligkeit – ein leeres, einfarbiges Bild hat kaum welche. */
export const frameContrast = (f: GrayFrame) => {
  if (f.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < f.length; i++) sum += f[i];
  const mean = sum / f.length;
  let sq = 0;
  for (let i = 0; i < f.length; i++) sq += (f[i] - mean) ** 2;
  return Math.sqrt(sq / f.length);
};

export interface AutoCaptureOptions {
  /** Breite der Bilder in Pixeln. */
  width: number;
  /** Höchste Abweichung zum vorigen Bild, die noch als „ruhig“ gilt (im Mittel und je Bereich). */
  stillThreshold?: number;
  stillBlockThreshold?: number;
  /** So viele ruhige Bilder in Folge, bevor ausgelöst wird. */
  stillFrames?: number;
  /** Mindestabweichung eines Bereichs zur letzten Aufnahme, damit es als neue Karte zählt. */
  changeThreshold?: number;
  /** Mindestkontrast, damit überhaupt etwas im Bild ist. */
  minContrast?: number;
  /** So viele weitere Versuche nach unlesbaren Aufnahmen. */
  maxRetries?: number;
}

export interface AutoCapture {
  /** Nächstes Bild auswerten; `true` heißt: jetzt auslösen. */
  feed: (frame: GrayFrame) => boolean;
  /** Vergessen, was zuletzt aufgenommen wurde (z. B. nach Kamerawechsel). */
  reset: () => void;
  /** Das aktuelle Bild wurde von Hand aufgenommen und zählt als erledigt. */
  captured: () => void;
  /** Die letzte Aufnahme war unlesbar: nach kurzer Pause noch einmal versuchen. */
  retry: () => void;
  /** Das Bild wird ab jetzt anders gedreht: Gemerktes mitdrehen, damit dieselbe Karte nicht als neue zählt. */
  remap: (transform: (frame: GrayFrame) => GrayFrame) => void;
}

export const createAutoCapture = ({
  width,
  stillThreshold = 4,
  stillBlockThreshold = 12,
  stillFrames = 4,
  changeThreshold = 16,
  minContrast = 18,
  maxRetries = 2,
}: AutoCaptureOptions): AutoCapture => {
  let previous: GrayFrame | null = null;
  let lastCaptured: GrayFrame | null = null;
  let still = 0;
  let retries = 0;
  let retryPending = false;

  return {
    feed(frame) {
      const quiet =
        previous !== null &&
        frameDifference(frame, previous) <= stillThreshold &&
        blockDifference(frame, previous, width) <= stillBlockThreshold;
      still = quiet ? still + 1 : 0;
      previous = frame;
      if (still < stillFrames) return false;
      if (frameContrast(frame) < minContrast) return false;
      const changed = !lastCaptured || blockDifference(frame, lastCaptured, width) >= changeThreshold;
      if (!changed && !retryPending) return false;
      if (changed) retries = 0;
      retryPending = false;
      lastCaptured = frame;
      still = 0;
      return true;
    },
    captured() {
      if (previous) lastCaptured = previous;
      retries = 0;
      retryPending = false;
      still = 0;
    },
    retry() {
      if (retries >= maxRetries) return;
      retries++;
      retryPending = true;
      // Rund eine Sekunde länger warten: Meist stellt die Kamera noch scharf.
      still = -4;
    },
    remap(transform) {
      previous = previous && transform(previous);
      lastCaptured = lastCaptured && transform(lastCaptured);
    },
    reset() {
      previous = null;
      lastCaptured = null;
      still = 0;
      retries = 0;
      retryPending = false;
    },
  };
};
