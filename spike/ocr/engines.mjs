// Jede Erkennung: recognize(Mat RGB, lang) -> [{text, confidence, x, y, w, h}] in Pixeln des Bilds.
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import yaml from 'js-yaml';
import sharp from 'sharp';
import { cv, M, warp } from './cv.mjs';
const THREADS = 4;

async function session(rt, file) {
  if (rt === 'node') { const o = await import('onnxruntime-node'), ort = o.InferenceSession ? o : o.default; return { ort, s: await ort.InferenceSession.create(file, { intraOpNumThreads: THREADS }) }; }
  const ort = await import('onnxruntime-web'); ort.env.wasm.numThreads = THREADS;
  return { ort, s: await ort.InferenceSession.create(readFileSync(file), { executionProviders: ['wasm'] }) };
}
const tensor = (ort, mat, mean, std) => { // Mat RGB -> 1x3xHxW in BGR-Reihenfolge
  const { rows: h, cols: w, data } = mat, n = h * w, f = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) f[c * n + i] = (data[i * 3 + 2 - c] / 255 - mean[c]) / std[c];
  return new ort.Tensor('float32', f, [1, 3, h, w]);
};
export async function paddle({ det, recs, rt = 'node', side = 1280 }) {
  const D = await session(rt, `models/${det}.onnx`), R = {};
  const pp = yaml.load(readFileSync(`models/${det}.yml`, 'utf8')).PostProcess;
  for (const m of new Set(Object.values(recs))) R[m] = { ...(await session(rt, `models/${m}.onnx`)), dict: ['', ...yaml.load(readFileSync(`models/${m}.yml`, 'utf8')).PostProcess.character_dict.map(String), ' '] };
  const boxes = async (img) => {
    const k = Math.min(1.5, side / Math.max(img.rows, img.cols)), w = Math.max(32, Math.round(img.cols * k / 32) * 32), h = Math.max(32, Math.round(img.rows * k / 32) * 32);
    const small = new cv.Mat(); cv.resize(img, small, new cv.Size(w, h));
    const out = (await D.s.run({ [D.s.inputNames[0]]: tensor(D.ort, small, [0.485, 0.456, 0.406], [0.229, 0.224, 0.225]) }))[D.s.outputNames[0]]; small.delete();
    const p = out.data, bin = new cv.Mat(h, w, cv.CV_8UC1); for (let i = 0; i < p.length; i++) bin.data[i] = p[i] > pp.thresh ? 255 : 0;
    const cs = new cv.MatVector(), hi = new cv.Mat(), res = []; cv.findContours(bin, cs, hi, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE);
    for (let i = 0; i < cs.size(); i++) {
      const c = cs.get(i), r = cv.minAreaRect(c), b = cv.boundingRect(c); let sum = 0, cnt = 0;
      for (let y = b.y; y < b.y + b.height; y++) for (let x = b.x; x < b.x + b.width; x++) if (bin.data[y * w + x]) { sum += p[y * w + x]; cnt++; }
      c.delete(); const { width: rw, height: rh } = r.size; if (Math.min(rw, rh) < 3 || sum / cnt < pp.box_thresh) continue;
      const g = 2 * (rw * rh * pp.unclip_ratio) / (2 * (rw + rh)), q = cv.RotatedRect.points({ center: r.center, size: { width: rw + g, height: rh + g }, angle: r.angle }).map((z) => [z.x * img.cols / w, z.y * img.rows / h]);
      const xs = [...q].sort((a, b) => a[0] - b[0]), l = xs.slice(0, 2).sort((a, b) => a[1] - b[1]), rr = xs.slice(2).sort((a, b) => a[1] - b[1]);
      res.push([l[0], rr[0], rr[1], l[1]]);
    }
    [bin, cs, hi].forEach((z) => z.delete()); return res;
  };
  return { async recognize(img, lang, bands) {
    const m = R[recs[lang] ?? recs.de], res = [];
    for (const q of await boxes(img)) {
      const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]); let w = Math.max(dist(q[0], q[1]), dist(q[3], q[2])), h = Math.max(dist(q[0], q[3]), dist(q[1], q[2]));
      const xs = q.map((p) => p[0]), ys = q.map((p) => p[1]), box = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
      if (bands && box.y + box.h / 2 > 0.2 * img.rows && box.y + box.h / 2 < 0.8 * img.rows) continue; // Regeltext braucht die Zuordnung nicht
      if (h > 1.5 * w) { res.push({ text: '', vertical: true, confidence: 0, ...box }); continue; }
      const tw = Math.min(1600, Math.max(16, Math.round(48 * w / h))), line = warp(img, q, tw, 48), pad = new cv.Mat();
      cv.copyMakeBorder(line, pad, 0, 0, 0, Math.max(0, 320 - tw), cv.BORDER_CONSTANT, new cv.Scalar(127, 127, 127));
      const o = (await m.s.run({ [m.s.inputNames[0]]: tensor(m.ort, pad, [0.5, 0.5, 0.5], [0.5, 0.5, 0.5]) }))[m.s.outputNames[0]]; line.delete(); pad.delete();
      const [, T, C] = o.dims; let last = 0, text = '', conf = 0, n = 0;
      for (let t = 0; t < T; t++) { let b = 0, v = -1; for (let c = 0; c < C; c++) { const z = o.data[t * C + c]; if (z > v) { v = z; b = c; } } if (b && b !== last) { text += m.dict[b]; conf += v; n++; } last = b; }
      if (n && conf / n >= 0.5) res.push({ text, confidence: conf / n, ...box });
    }
    return res;
  } };
}
const png = (img) => sharp(Buffer.from(img.data), { raw: { width: img.cols, height: img.rows, channels: 3 } }).png({ compressionLevel: 1 }).toBuffer();
export async function winrt() {
  const dir = mkdtempSync(join(tmpdir(), 'ocr-')), p = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'winrt.ps1'], { stdio: ['pipe', 'pipe', 'inherit'] });
  const it = createInterface({ input: p.stdout })[Symbol.asyncIterator](); console.error('WinRT-Sprachen:', (await it.next()).value); let k = 0;
  return { async recognize(img, lang) { const f = join(dir, `${k++ % 4}.png`); writeFileSync(f, await png(img)); p.stdin.write(`${lang}|${f}\n`); const r = JSON.parse((await it.next()).value); if (r.error) throw new Error(r.error); return [].concat(r.lines ?? []).map((l) => ({ confidence: 0.9, ...l })); }, close: () => p.stdin.end() };
}
export async function tesseract() {
  const { createWorker } = await import('tesseract.js'); const w = {};
  return { async recognize(img, lang) { const L = lang === 'ja' ? 'jpn' : 'deu+eng'; w[L] ??= await createWorker(L.split('+')); await w[L].setParameters({ tessedit_pageseg_mode: '11' });
    const r = await w[L].recognize(await png(img), {}, { blocks: true }); return (r.data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines)).filter((l) => l.confidence > 30).map((l) => ({ text: l.text.trim(), confidence: l.confidence / 100, x: l.bbox.x0, y: l.bbox.y0, w: l.bbox.x1 - l.bbox.x0, h: l.bbox.y1 - l.bbox.y0 })); }, close: async () => { for (const x of Object.values(w)) await x.terminate(); } };
}
export const ENGINES = {
  'v6small': () => paddle({ det: 'PP-OCRv6_small_det', recs: { de: 'PP-OCRv6_small_rec' } }),
  'v6small-b': async () => ({ ...(await paddle({ det: 'PP-OCRv6_small_det', recs: { de: 'PP-OCRv6_small_rec' } })), fast: true }),
  'v6small-wasm': () => paddle({ det: 'PP-OCRv6_small_det', recs: { de: 'PP-OCRv6_small_rec' }, rt: 'web' }),
  'v6tiny': () => paddle({ det: 'PP-OCRv6_tiny_det', recs: { de: 'PP-OCRv6_tiny_rec' } }),
  'v5mobile': () => paddle({ det: 'PP-OCRv5_mobile_det', recs: { de: 'latin_PP-OCRv5_mobile_rec', ja: 'PP-OCRv5_mobile_rec' } }),
  winrt, tesseract,
};
