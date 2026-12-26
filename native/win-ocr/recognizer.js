// Texterkennung mit PaddleOCR (PP-OCRv6 small) über ONNX Runtime: ein Modell
// findet Textzeilen, das zweite liest sie. Beide laufen auf dem Rechner, ein
// Netzzugriff findet nicht statt. Die Modelle holt scripts/build-win-ocr.mjs.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { warp } = require('./opencv');

// Längste Kante für die Zeilensuche; kleine Ausschnitte höchstens 1,5-fach vergrößern.
const DETECT_EDGE = 1280;
const DETECT_MAX_SCALE = 1.5;
// Eingabehöhe des Lesemodells, vom Training vorgegeben.
const LINE_HEIGHT = 48;
const LINE_MIN_WIDTH = 320;
const LINE_MAX_WIDTH = 1600;
const MIN_CONFIDENCE = 0.5;

/**
 * Das Modell zieht Set-Code und Sprache zusammen („SVPEN“ statt „SVP EN“), weil
 * auf der Karte kaum Abstand dazwischen ist. Die Zuordnung braucht die Lücke.
 */
const splitSetCode = (text) =>
  text.replace(/(^|[^A-Za-z0-9])([A-Z][A-Z0-9]{1,3}[a-z]?)(DE|EN|FR|IT|ES|PT|NL)(?![A-Za-z])/, '$1$2 $3');

/** CTC-Ausgabe (T Schritte × C Zeichen) in Text: je Schritt das beste Zeichen, Wiederholungen und Leerstellen weg. */
const decodeCtc = (data, steps, classes, dict) => {
  let last = 0;
  let text = '';
  let sum = 0;
  let count = 0;
  for (let t = 0; t < steps; t++) {
    let best = 0;
    let value = -1;
    for (let c = 0; c < classes; c++) {
      const v = data[t * classes + c];
      if (v > value) {
        value = v;
        best = c;
      }
    }
    if (best && best !== last) {
      text += dict[best] ?? '';
      sum += value;
      count++;
    }
    last = best;
  }
  return { text, confidence: count ? sum / count : 0 };
};

/** Bild (RGB) als 1×3×H×W-Tensor in BGR-Reihenfolge, so wie die Modelle trainiert wurden. */
const toTensor = (ort, mat, mean, std) => {
  const { rows, cols, data } = mat;
  const n = rows * cols;
  const out = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < 3; c++) out[c * n + i] = (data[i * 3 + 2 - c] / 255 - mean[c]) / std[c];
  }
  return new ort.Tensor('float32', out, [1, 3, rows, cols]);
};

const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Lädt beide Modelle. `recognize(Mat RGB, { edgesOnly })` liefert Zeilen in Pixeln des Bilds. */
async function createRecognizer(cv, modelDir) {
  const ort = require('onnxruntime-node');
  const config = JSON.parse(fs.readFileSync(path.join(modelDir, 'config.json'), 'utf8'));
  // Leerstelle vorn, Leerzeichen hinten: so nummeriert das Modell seine Zeichen.
  const dict = ['', ...config.characters, ' '];
  const options = { intraOpNumThreads: Math.max(1, Math.min(4, os.availableParallelism())) };
  const [detector, reader] = await Promise.all(
    ['det.onnx', 'rec.onnx'].map((file) => ort.InferenceSession.create(path.join(modelDir, file), options))
  );
  const run = async (session, tensor) => (await session.run({ [session.inputNames[0]]: tensor }))[session.outputNames[0]];

  /** Findet Textzeilen als Vierecke (oben links zuerst, im Uhrzeigersinn). */
  const findLines = async (img) => {
    const k = Math.min(DETECT_MAX_SCALE, DETECT_EDGE / Math.max(img.rows, img.cols));
    const w = Math.max(32, Math.round((img.cols * k) / 32) * 32);
    const h = Math.max(32, Math.round((img.rows * k) / 32) * 32);
    const small = new cv.Mat();
    cv.resize(img, small, new cv.Size(w, h));
    const tensor = toTensor(ort, small, [0.485, 0.456, 0.406], [0.229, 0.224, 0.225]);
    small.delete();
    const heat = (await run(detector, tensor)).data;

    const mask = new cv.Mat(h, w, cv.CV_8UC1);
    for (let i = 0; i < heat.length; i++) mask.data[i] = heat[i] > config.threshold ? 255 : 0;
    const contours = new cv.MatVector();
    const hierarchy = new cv.Mat();
    cv.findContours(mask, contours, hierarchy, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE);
    const found = [];
    for (let i = 0; i < contours.size(); i++) {
      const contour = contours.get(i);
      const rect = cv.minAreaRect(contour);
      const box = cv.boundingRect(contour);
      contour.delete();
      let sum = 0;
      let count = 0;
      for (let y = box.y; y < box.y + box.height; y++) {
        for (let x = box.x; x < box.x + box.width; x++) {
          if (!mask.data[y * w + x]) continue;
          sum += heat[y * w + x];
          count++;
        }
      }
      const { width, height } = rect.size;
      if (Math.min(width, height) < 3 || !count || sum / count < config.boxThreshold) continue;
      // Das Modell markiert nur den Kern der Zeile; auf volle Höhe aufweiten.
      const grow = (width * height * config.unclipRatio) / (width + height);
      const points = cv.RotatedRect.points({
        center: rect.center,
        size: { width: width + grow, height: height + grow },
        angle: rect.angle,
      }).map((p) => [(p.x * img.cols) / w, (p.y * img.rows) / h]);
      const byX = [...points].sort((a, b) => a[0] - b[0]);
      const left = byX.slice(0, 2).sort((a, b) => a[1] - b[1]);
      const right = byX.slice(2).sort((a, b) => a[1] - b[1]);
      found.push([left[0], right[0], right[1], left[1]]);
    }
    for (const m of [mask, contours, hierarchy]) m.delete();
    return found;
  };

  const readLine = async (img, quad, width, height) => {
    const w = Math.min(LINE_MAX_WIDTH, Math.max(16, Math.round((LINE_HEIGHT * width) / height)));
    const line = warp(cv, img, quad, w, LINE_HEIGHT);
    const padded = new cv.Mat();
    cv.copyMakeBorder(line, padded, 0, 0, 0, Math.max(0, LINE_MIN_WIDTH - w), cv.BORDER_CONSTANT, new cv.Scalar(127, 127, 127));
    const tensor = toTensor(ort, padded, [0.5, 0.5, 0.5], [0.5, 0.5, 0.5]);
    line.delete();
    padded.delete();
    const { data, dims } = await run(reader, tensor);
    return decodeCtc(data, dims[1], dims[2], dict);
  };

  /**
   * `edgesOnly`: Regeltext in der Mitte der Karte auslassen – die Zuordnung
   * braucht ihn nicht, und das Lesen kostet die meiste Zeit.
   * Hochkant stehende Zeilen kommen ungelesen zurück (`vertical`).
   */
  const recognize = async (img, { edgesOnly = false } = {}) => {
    const lines = [];
    for (const quad of await findLines(img)) {
      const width = Math.max(distance(quad[0], quad[1]), distance(quad[3], quad[2]));
      const height = Math.max(distance(quad[0], quad[3]), distance(quad[1], quad[2]));
      const xs = quad.map((p) => p[0]);
      const ys = quad.map((p) => p[1]);
      const x = Math.min(...xs);
      const y = Math.min(...ys);
      const box = { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
      const middle = (box.y + box.h / 2) / img.rows;
      if (edgesOnly && middle > 0.2 && middle < 0.8) continue;
      if (height > 1.5 * width) {
        lines.push({ text: '', vertical: true, confidence: 0, ...box });
        continue;
      }
      const { text, confidence } = await readLine(img, quad, width, height);
      if (text && confidence >= MIN_CONFIDENCE) lines.push({ text: splitSetCode(text), confidence, ...box });
    }
    return lines;
  };

  return { recognize };
}

module.exports = { createRecognizer, decodeCtc, splitSetCode };
