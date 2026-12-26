// Erzeugt je Karte drei Bilder: sauber, foto, hart (nachgestellte Fotos, kein Ersatz für echte).
import { readFileSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import sharp from 'sharp';
import { cv, M } from './cv.mjs';
const [i, n] = (process.argv[2] ?? '0/1').split('/').map(Number);
mkdirSync('data', { recursive: true });
const cards = JSON.parse(readFileSync('cards.json', 'utf8'));
const seeded = (s) => () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
async function get(url) { for (let t = 0; t < 4; t++) { try { const r = await fetch(url); if (r.ok) return Buffer.from(await r.arrayBuffer()); } catch {} await new Promise((r) => setTimeout(r, 800 * (t + 1))); } throw new Error(url); }
export async function photo(card, W, H, cardH, o, rnd) {
  const { data, info } = card, cw = cardH * 63 / 88, rot = ((rnd() - 0.5) * 2 * o.rot + (o.flip ? 180 : 0)) * Math.PI / 180;
  const cx = W / 2 + (rnd() - 0.5) * W * 0.08, cy = H / 2 + (rnd() - 0.5) * (H - cardH) * 0.3, j = o.persp * cardH;
  const q = [[-cw / 2, -cardH / 2], [cw / 2, -cardH / 2], [cw / 2, cardH / 2], [-cw / 2, cardH / 2]].map(([x, y]) => [cx + x * Math.cos(rot) - y * Math.sin(rot) + (rnd() - 0.5) * 2 * j, cy + x * Math.sin(rot) + y * Math.cos(rot) + (rnd() - 0.5) * 2 * j]);
  const src = M(cv.CV_8UC4, info.height, info.width, data);
  const a = M(cv.CV_32FC2, 4, 1, [0, 0, info.width, 0, info.width, info.height, 0, info.height]), b = M(cv.CV_32FC2, 4, 1, q.flat());
  const t = cv.getPerspectiveTransform(a, b), out = new cv.Mat();
  cv.warpPerspective(src, out, t, new cv.Size(W, H), cv.INTER_CUBIC, cv.BORDER_CONSTANT, new cv.Scalar(0, 0, 0, 0));
  // Untergrund: Holz/Stoff/Tischplatte in wechselnder Farbe und Helligkeit.
  const base = [[196, 170, 135], [70, 72, 78], [225, 225, 220], [90, 60, 40], [40, 70, 110]][Math.floor(rnd() * 5)], f = 0.01 + rnd() * 0.03, amp = 5 + rnd() * 10;
  const gx = q[0][0] + rnd() * (q[1][0] - q[0][0]), gy = cy + (rnd() - 0.5) * cardH * 0.7, gr = cardH * (0.1 + rnd() * 0.12), lx = rnd() - 0.5, ly = rnd() - 0.5;
  const px = Buffer.alloc(W * H * 3), d = out.data;
  for (let y = 0, k = 0, m = 0; y < H; y++) for (let x = 0; x < W; x++, k += 4, m += 3) {
    const al = d[k + 3] / 255, tex = amp * Math.sin(x * f + 4 * Math.sin(y * f * 0.35)), light = 1 + o.shade * (lx * (x / W - 0.5) + ly * (y / H - 0.5)) * 2;
    const g = o.glare * Math.exp(-(((x - gx) ** 2 + ((y - gy) * 0.6) ** 2) / (gr * gr))) * al, noise = (rnd() + rnd() - 1) * o.noise;
    for (let c = 0; c < 3; c++) { let v = (d[k + c] * al + (base[c] + tex) * (1 - al)) * light * o.gain; v += (255 - v) * g; px[m + c] = Math.max(0, Math.min(255, v + noise)); }
  }
  [src, a, b, t, out].forEach((z) => z.delete());
  return sharp(px, { raw: { width: W, height: H, channels: 3 } }).blur(o.blur).jpeg({ quality: o.q }).toBuffer();
}
for (const [k, c] of cards.entries()) {
  if (k % n !== i) continue; const key = String(k).padStart(2, '0');
  if (existsSync(`data/${key}-hart.jpg`)) continue;
  const raw = await get(`${c.image}/high.webp`), rnd = seeded(1000 + k * 7919);
  const card = await sharp(raw).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  writeFileSync(`data/${key}-sauber.jpg`, await sharp(raw).flatten({ background: '#fff' }).jpeg({ quality: 92 }).toBuffer());
  writeFileSync(`data/${key}-foto.jpg`, await photo(card, 1500, 2000, 1350, { rot: 6, persp: 0.015, shade: 0.25, glare: 0.35, noise: 8, gain: 0.95, blur: 0.8, q: 88 }, rnd));
  writeFileSync(`data/${key}-hart.jpg`, await photo(card, 1920, 1080, 900, { rot: 12, persp: 0.03, shade: 0.5, glare: 0.7, noise: 18, gain: 0.85, blur: 0.9, q: 78, flip: k % 4 === 0 }, rnd));
}
