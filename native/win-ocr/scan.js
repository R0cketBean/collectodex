// Ablauf wie scan() in native/card-ocr/CardRecognition.swift: Karte im Foto
// suchen, entzerren, lesen, Fußzeile vergrößert noch einmal lesen. Das Ergebnis
// hat dieselbe Form; Änderungen dort hier nachziehen.

const { warp } = require('./opencv');

const NUMBER = /\d{1,3}\s*\/\s*\d{2,3}/;
const FOOTER = /\d{1,3}\s*\/\s*\d{2,3}|illus|©|pok[eé]mon\//i;
const CARD_RATIO = 63 / 88;
// Unterer Rand, links und rechts: Set-Code und Nummer sind winzig gedruckt.
const FOOTER_FRAMES = [
  [0, 0.88, 0.6, 0.12],
  [0.6, 0.88, 0.4, 0.12],
];
const PREVIEW_HEIGHT = 700;

const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/**
 * Bringt die vier Ecken in die Reihenfolge oben links, oben rechts, unten
 * rechts, unten links. Liegt die Karte quer, wird sie ins Hochformat gedreht
 * (`turns`: Vierteldrehungen im Uhrzeigersinn).
 */
const orderCorners = (points) => {
  const cx = points.reduce((s, p) => s + p[0], 0) / 4;
  const cy = points.reduce((s, p) => s + p[1], 0) / 4;
  const round = [...points].sort((a, b) => Math.atan2(a[1] - cy, a[0] - cx) - Math.atan2(b[1] - cy, b[0] - cx));
  let first = 0;
  round.forEach((p, i) => {
    if (p[0] + p[1] < round[first][0] + round[first][1]) first = i;
  });
  let quad = [...round.slice(first), ...round.slice(0, first)];
  let w = (distance(quad[0], quad[1]) + distance(quad[3], quad[2])) / 2;
  let h = (distance(quad[0], quad[3]) + distance(quad[1], quad[2])) / 2;
  let turns = 0;
  if (w > h) {
    quad = [quad[3], quad[0], quad[1], quad[2]];
    [w, h] = [h, w];
    turns = 1;
  }
  return { quad, w, h, turns };
};

/** Mögliche Karten im Foto, beste zuerst (höchstens drei). */
function findCards(cv, img) {
  const k = 640 / Math.max(img.rows, img.cols);
  const small = new cv.Mat();
  cv.resize(img, small, new cv.Size(0, 0), k, k, cv.INTER_AREA);
  const area = small.rows * small.cols;

  // Helligkeit, Farbtöne und Sättigung getrennt: Je nach Untergrund hebt sich
  // der Kartenrand nur in einem davon ab.
  const planes = [];
  const channels = new cv.MatVector();
  for (const [code, picks] of [
    [cv.COLOR_RGB2Lab, [0, 1, 2]],
    [cv.COLOR_RGB2HSV, [1]],
  ]) {
    const converted = new cv.Mat();
    cv.cvtColor(small, converted, code);
    cv.split(converted, channels);
    for (const i of picks) {
      const channel = channels.get(i);
      planes.push(channel.clone());
      channel.delete();
    }
    converted.delete();
  }

  const found = [];
  const collect = (binary) => {
    const contours = new cv.MatVector();
    const hierarchy = new cv.Mat();
    cv.findContours(binary, contours, hierarchy, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE);
    for (let i = 0; i < contours.size(); i++) {
      const contour = contours.get(i);
      const hull = new cv.Mat();
      cv.convexHull(contour, hull);
      contour.delete();
      const size = cv.contourArea(hull);
      if (size > 0.08 * area && size < 0.97 * area) {
        for (const tolerance of [0.02, 0.04, 0.06]) {
          const corners = new cv.Mat();
          cv.approxPolyDP(hull, corners, tolerance * cv.arcLength(hull, true), true);
          const isQuad = corners.rows === 4;
          if (isQuad) {
            const points = [0, 1, 2, 3].map((j) => [corners.data32S[j * 2] / k, corners.data32S[j * 2 + 1] / k]);
            found.push({ ...orderCorners(points), area: size / area });
          }
          corners.delete();
          if (isQuad) break;
        }
      }
      hull.delete();
    }
    contours.delete();
    hierarchy.delete();
  };

  const thin = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(3, 3));
  const thick = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(7, 7));
  for (const plane of planes) {
    const blurred = new cv.Mat();
    const binary = new cv.Mat();
    cv.GaussianBlur(plane, blurred, new cv.Size(5, 5), 0);
    for (const [low, high] of [
      [20, 60],
      [50, 150],
    ]) {
      cv.Canny(blurred, binary, low, high);
      cv.dilate(binary, binary, thin);
      collect(binary);
    }
    cv.threshold(blurred, binary, 0, 255, cv.THRESH_BINARY + cv.THRESH_OTSU);
    cv.morphologyEx(binary, binary, cv.MORPH_CLOSE, thick);
    collect(binary);
    cv.bitwise_not(binary, binary);
    collect(binary);
    for (const m of [plane, blurred, binary]) m.delete();
  }
  for (const m of [small, channels, thin, thick]) m.delete();

  // Große Vierecke mit dem Seitenverhältnis einer Karte zuerst; fast gleiche nur einmal.
  const value = (f) => f.area * (1 - 2 * Math.abs(f.w / f.h - CARD_RATIO));
  const cards = [];
  for (const f of found.filter((c) => c.w / c.h > 0.6 && c.w / c.h < 0.85).sort((a, b) => value(b) - value(a))) {
    if (!cards.some((c) => c.quad.every((p, i) => distance(p, f.quad[i]) < 0.04 * c.h))) cards.push(f);
  }
  return cards.slice(0, 3);
}

/** Zeilen aus Pixeln eines Ausschnitts in 0…1 der ganzen Karte umrechnen. */
const normalize = (lines, width, height, pass, [fx, fy, fw, fh] = [0, 0, 1, 1]) =>
  lines
    .filter((l) => l.text)
    .map((l) => ({
      text: l.text,
      confidence: l.confidence,
      pass,
      x: fx + (l.x / width) * fw,
      y: fy + (l.y / height) * fh,
      w: (l.w / width) * fw,
      h: (l.h / height) * fh,
    }));

/** Wie viel Text sicher gelesen ist – zum Vergleich zweier Ausrichtungen. */
const readability = (lines) =>
  lines.reduce(
    (sum, l) => sum + (l.confidence > 0.7 ? l.text.replace(/[^\p{L}\d]/gu, '').length * (l.confidence - 0.6) : 0),
    0
  );

const isSideways = (lines) => lines.length > 3 && lines.filter((l) => l.vertical || l.h > 1.5 * l.w).length * 2 > lines.length;

/**
 * Liest einen Ausschnitt; null, wenn er keine ganze Karte sein kann (Text
 * läuft darin senkrecht). `card` im Ergebnis muss der Aufrufer freigeben.
 */
async function read(cv, recognizer, image, startTurns, isCard) {
  let card = image.clone();
  let turns = startTurns;
  const rotate = (code) => {
    const out = new cv.Mat();
    cv.rotate(card, out, code);
    card.delete();
    card = out;
  };
  const options = { edgesOnly: isCard };
  let full = await recognizer.recognize(card, options);
  if (isSideways(full)) {
    if (isCard) {
      card.delete();
      return null;
    }
    rotate(cv.ROTATE_90_CLOCKWISE);
    turns += 1;
    full = await recognizer.recognize(card, options);
  }
  // Anders als Apples Vision liest das Modell keine Schrift auf dem Kopf: ohne
  // lesbare Fußzeile unten die Karte auch andersherum versuchen.
  const hasFooter = (lines) => lines.some((l) => FOOTER.test(l.text) && l.y + l.h / 2 > card.rows / 2);
  let uprightKnown = hasFooter(full);
  if (!uprightKnown) {
    rotate(cv.ROTATE_180);
    const other = await recognizer.recognize(card, options);
    if (hasFooter(other) || readability(other) > readability(full)) {
      uprightKnown = hasFooter(other);
      full = other;
      turns += 2;
    } else {
      rotate(cv.ROTATE_180);
    }
  }

  const W = card.cols;
  const H = card.rows;
  const lines = normalize(full, W, H, 'full');
  for (const frame of FOOTER_FRAMES) {
    const [fx, fy, fw, fh] = frame;
    const part = card.roi(new cv.Rect(Math.round(fx * W), Math.round(fy * H), Math.floor(fw * W), Math.floor(fh * H)));
    const zoomed = new cv.Mat();
    const factor = Math.max(1, Math.min(4, 1280 / part.cols));
    cv.resize(part, zoomed, new cv.Size(0, 0), factor, factor, cv.INTER_CUBIC);
    part.delete();
    const { cols, rows } = zoomed;
    const small = await recognizer.recognize(zoomed);
    zoomed.delete();
    lines.push(...normalize(small, cols, rows, 'bottom', frame));
  }
  return {
    card,
    isCard,
    lines,
    turn: uprightKnown ? turns % 4 : undefined,
    hasNumber: lines.some((l) => NUMBER.test(l.text)),
    hasFooter: lines.some((l) => l.y > 0.85 && FOOTER.test(l.text)),
  };
}

/** Kleine Fassung der gelesenen Karte als BGRA-Pixel. */
const makePreview = (cv, card) => {
  const factor = Math.min(1, PREVIEW_HEIGHT / card.rows);
  const small = new cv.Mat();
  const bgra = new cv.Mat();
  cv.resize(card, small, new cv.Size(0, 0), factor, factor, cv.INTER_AREA);
  cv.cvtColor(small, bgra, cv.COLOR_RGB2BGRA);
  const preview = { data: Buffer.from(bgra.data), width: bgra.cols, height: bgra.rows };
  small.delete();
  bgra.delete();
  return preview;
};

/** Liest eine Karte aus rohen BGRA-Pixeln. */
async function scan(cv, recognizer, { data, width, height }) {
  const source = new cv.Mat(height, width, cv.CV_8UC4);
  source.data.set(data);
  const photo = new cv.Mat();
  cv.cvtColor(source, photo, cv.COLOR_BGRA2RGB);
  source.delete();

  let best = null;
  let firstCard = null;
  try {
    for (const candidate of findCards(cv, photo)) {
      const h = Math.round(Math.max(900, Math.min(1400, candidate.h)));
      const flat = warp(cv, photo, candidate.quad, Math.round(h * CARD_RATIO), h, cv.INTER_CUBIC);
      const reading = await read(cv, recognizer, flat, candidate.turns, true);
      flat.delete();
      if (!reading) continue;
      // Fußzeile lesbar: Der Ausschnitt sitzt richtig, weitere bringen nichts.
      if (reading.hasNumber || reading.hasFooter) {
        best = reading;
        break;
      }
      if (firstCard) reading.card.delete();
      else firstCard = reading;
    }
    if (!best) {
      // Ohne Nummer im Ausschnitt das ganze Bild lesen; hilft auch das nicht,
      // bleibt die gefundene Karte (für Name und Bildvergleich).
      const whole = await read(cv, recognizer, photo, 0, false);
      best = whole.hasNumber || !firstCard ? whole : firstCard;
      if (best !== whole) whole.card.delete();
    }
    return {
      result: {
        width: best.card.cols,
        height: best.card.rows,
        cardDetected: best.isCard,
        ...(best.turn === undefined ? {} : { turn: best.turn }),
        lines: best.lines,
      },
      preview: makePreview(cv, best.card),
    };
  } finally {
    photo.delete();
    best?.card.delete();
    if (firstCard && firstCard !== best) firstCard.card.delete();
  }
}

module.exports = { scan, orderCorners };
