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
// Aus der Hand (iPhone-App) wackelt das Bild immer etwas. Dafür rechnet
// `handheld` kleine Verschiebungen heraus, bevor verglichen wird.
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

/** So weit (in Pixeln) darf das Bild aus der Hand insgesamt verrutscht sein. */
const MAX_SHIFT = 6;
/** So weit darf sich ein Pixel zusätzlich bewegt haben (Kippen, Abstand, Bruchteile). */
const SLACK = 1;

/**
 * Wie `blockDifference`, aber unempfindlich gegen das Wackeln einer Hand: Erst
 * wird die Verschiebung gesucht, bei der beide Bilder am besten passen, dann
 * zählt nur, was auch in der Nachbarschaft kein passendes Pixel findet.
 * Verglichen wird die Bildmitte; am Rand kommt beim Wackeln Neues ins Bild.
 */
export const handheldDifference = (a: GrayFrame, b: GrayFrame, width: number): { difference: number; shift: number } => {
  if (a.length !== b.length || a.length === 0) return { difference: 255, shift: MAX_SHIFT };
  const height = a.length / width;
  const margin = MAX_SHIFT + SLACK;
  let best = Infinity;
  let dx = 0;
  let dy = 0;
  for (let sy = -MAX_SHIFT; sy <= MAX_SHIFT; sy++) {
    for (let sx = -MAX_SHIFT; sx <= MAX_SHIFT; sx++) {
      let sum = 0;
      for (let y = margin; y < height - margin; y++)
        for (let x = margin; x < width - margin; x++) sum += Math.abs(a[y * width + x] - b[(y + sy) * width + x + sx]);
      if (sum < best) {
        best = sum;
        dx = sx;
        dy = sy;
      }
    }
  }
  /** Abstand eines Pixels zum Helligkeitsbereich der Nachbarschaft im anderen Bild. */
  const outside = (value: number, other: GrayFrame, cx: number, cy: number) => {
    let low = 255;
    let high = 0;
    for (let y = cy - SLACK; y <= cy + SLACK; y++) {
      for (let x = cx - SLACK; x <= cx + SLACK; x++) {
        const v = other[y * width + x];
        if (v < low) low = v;
        if (v > high) high = v;
      }
    }
    return Math.max(0, low - value, value - high);
  };
  let max = 0;
  for (let top = margin; top + BLOCK <= height - margin; top += BLOCK / 2) {
    for (let left = margin; left + BLOCK <= width - margin; left += BLOCK / 2) {
      let sum = 0;
      for (let y = top; y < top + BLOCK; y++) {
        for (let x = left; x < left + BLOCK; x++) {
          sum += Math.max(
            outside(a[y * width + x], b, x + dx, y + dy),
            outside(b[(y + dy) * width + x + dx], a, x, y)
          );
        }
      }
      max = Math.max(max, sum / (BLOCK * BLOCK));
    }
  }
  return { difference: max, shift: Math.max(Math.abs(dx), Math.abs(dy)) };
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
  /** Kamera in der Hand statt auf einem Ständer: leichtes Wackeln gilt als ruhig. */
  handheld?: boolean;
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
  handheld = false,
  stillThreshold = 4,
  stillBlockThreshold = 12,
  // Aus der Hand schneller zugreifen, dafür öfter neu versuchen, falls es verwischt war.
  stillFrames = handheld ? 2 : 4,
  // Andere Karten liegen beim Vergleich aus der Hand weit darüber (gemessen ab 65).
  changeThreshold = handheld ? 24 : 16,
  minContrast = 18,
  maxRetries = handheld ? 5 : 2,
}: AutoCaptureOptions): AutoCapture => {
  let previous: GrayFrame | null = null;
  let lastCaptured: GrayFrame | null = null;
  let still = 0;
  let retries = 0;
  let retryPending = false;

  const isQuiet = (frame: GrayFrame, before: GrayFrame) => {
    if (!handheld) {
      return (
        frameDifference(frame, before) <= stillThreshold && blockDifference(frame, before, width) <= stillBlockThreshold
      );
    }
    // Weiter verrutscht heißt: Das Handy ist unterwegs, die Aufnahme würde verwischen.
    const { difference, shift } = handheldDifference(frame, before, width);
    return shift <= 2 && difference <= stillBlockThreshold;
  };
  const isNewCard = (frame: GrayFrame, last: GrayFrame) =>
    (handheld ? handheldDifference(frame, last, width).difference : blockDifference(frame, last, width)) >= changeThreshold;

  return {
    feed(frame) {
      const quiet = previous !== null && isQuiet(frame, previous);
      still = quiet ? still + 1 : 0;
      previous = frame;
      if (still < stillFrames) return false;
      if (frameContrast(frame) < minContrast) return false;
      const changed = !lastCaptured || isNewCard(frame, lastCaptured);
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
      // Etwas länger warten (am Ständer rund eine Sekunde): Meist stellt die Kamera noch scharf.
      still = handheld ? -1 : -4;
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
