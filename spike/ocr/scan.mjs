// Nachbau von scan() aus CardRecognition.swift: Karte suchen, entzerren, lesen, Fußzeile vergrößert lesen.
import sharp from 'sharp';
import { cv, warp } from './cv.mjs';
const NUMBER = /\d{1,3}\s*\/\s*\d{2,3}/, FOOTER = /\d{1,3}\s*\/\s*\d{2,3}|illus|©|pok[eé]mon\//i;
export function quads(img) {
  const k = 640 / Math.max(img.rows, img.cols), s = new cv.Mat(), found = []; cv.resize(img, s, new cv.Size(0, 0), k, k, cv.INTER_AREA);
  const ch = new cv.MatVector(), hsv = new cv.Mat(), lab = new cv.Mat(); cv.cvtColor(s, hsv, cv.COLOR_RGB2HSV); cv.cvtColor(s, lab, cv.COLOR_RGB2Lab);
  const planes = []; for (const m of [lab, hsv]) { cv.split(m, ch); for (const i of m === lab ? [0, 1, 2] : [1]) planes.push(ch.get(i).clone()); }
  const kern = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(3, 3)), big = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(7, 7)), A = s.rows * s.cols;
  const collect = (bin) => { const cs = new cv.MatVector(), hi = new cv.Mat(); cv.findContours(bin, cs, hi, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE);
    for (let i = 0; i < cs.size(); i++) { const c = cs.get(i), hull = new cv.Mat(); cv.convexHull(c, hull); const area = cv.contourArea(hull);
      if (area > 0.08 * A && area < 0.97 * A) for (const e of [0.02, 0.04, 0.06]) { const ap = new cv.Mat(); cv.approxPolyDP(hull, ap, e * cv.arcLength(hull, true), true);
        if (ap.rows === 4) { const p = [0, 1, 2, 3].map((j) => [ap.data32S[j * 2] / k, ap.data32S[j * 2 + 1] / k]); found.push({ p, fill: area / Math.max(1, cv.contourArea(ap)), area: area / A }); ap.delete(); break; } ap.delete(); }
      c.delete(); hull.delete(); } cs.delete(); hi.delete(); };
  for (const p of planes) { const b = new cv.Mat(), e = new cv.Mat(); cv.GaussianBlur(p, b, new cv.Size(5, 5), 0);
    for (const [lo, hi] of [[20, 60], [50, 150]]) { cv.Canny(b, e, lo, hi); cv.dilate(e, e, kern); collect(e); }
    cv.threshold(b, e, 0, 255, cv.THRESH_BINARY + cv.THRESH_OTSU); cv.morphologyEx(e, e, cv.MORPH_CLOSE, big); collect(e); cv.bitwise_not(e, e); collect(e); [p, b, e].forEach((z) => z.delete()); }
  [s, ch, hsv, lab, kern, big].forEach((z) => z.delete());
  const D = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const good = found.map((f) => { const c = [0, 1].map((i) => f.p.reduce((t, q) => t + q[i], 0) / 4), o = [...f.p].sort((a, b) => Math.atan2(a[1] - c[1], a[0] - c[0]) - Math.atan2(b[1] - c[1], b[0] - c[0]));
    // Beginn: obere linke Ecke; Querformat um eine Ecke weiterdrehen.
    let i0 = 0; o.forEach((q, i) => { if (q[0] + q[1] < o[i0][0] + o[i0][1]) i0 = i; }); let q = [...o.slice(i0), ...o.slice(0, i0)]; let w = (D(q[0], q[1]) + D(q[3], q[2])) / 2, h = (D(q[0], q[3]) + D(q[1], q[2])) / 2, turns = 0;
    if (w > h) { q = [q[3], q[0], q[1], q[2]]; [w, h] = [h, w]; turns = 1; } return { ...f, q, w, h, turns, ratio: w / h, c }; }).filter((f) => f.ratio > 0.6 && f.ratio < 0.85)
    .sort((a, b) => b.area * (1 - 2 * Math.abs(b.ratio - 0.716)) - a.area * (1 - 2 * Math.abs(a.ratio - 0.716)));
  const uniq = []; for (const g of good) if (!uniq.some((u) => u.q.every((p, i) => D(p, g.q[i]) < 0.04 * u.h))) uniq.push(g); return uniq.slice(0, 3);
}
const norm = (ls, W, H, pass, f = [0, 0, 1, 1]) => ls.filter((l) => l.text).map((l) => ({ text: l.text, confidence: l.confidence, pass, x: f[0] + l.x / W * f[2], y: f[1] + l.y / H * f[3], w: l.w / W * f[2], h: l.h / H * f[3] }));
async function read(eng, img, lang, isCard) {
  let card = img.clone(), full = await eng.recognize(card, lang, isCard);
  const turn = (code) => { const t = new cv.Mat(); cv.rotate(card, t, code); card.delete(); card = t; };
  const score = (ls) => ls.reduce((s, l) => s + (l.confidence > 0.7 ? l.text.replace(/[^\p{L}\d]/gu, '').length * (l.confidence - 0.6) : 0), 0);
  const side = full.filter((l) => l.vertical || l.h > 1.5 * l.w).length * 2 > full.length && full.length > 3;
  if (side) { if (isCard) { card.delete(); return null; } turn(cv.ROTATE_90_CLOCKWISE); full = await eng.recognize(card, lang); }
  // Anders als Vision liest das Modell keine Schrift auf dem Kopf: ohne lesbare Fußzeile unten auch andersherum versuchen.
  const foot = (ls) => ls.some((l) => FOOTER.test(l.text) && l.y + l.h / 2 > card.rows / 2);
  if (!foot(full)) { const before = card.clone(); turn(cv.ROTATE_180); const other = await eng.recognize(card, lang, isCard); if (foot(other) || score(other) > score(full)) { full = other; before.delete(); } else { card.delete(); card = before; } }
  const W = card.cols, H = card.rows, out = norm(full, W, H, 'full');
  for (const f of [[0, 0.88, 0.6, 0.12], [0.6, 0.88, 0.4, 0.12]]) { const roi = card.roi(new cv.Rect(Math.round(f[0] * W), Math.round(f[1] * H), Math.floor(f[2] * W), Math.floor(f[3] * H))), z = new cv.Mat(), k = Math.max(1, Math.min(4, 1280 / roi.cols)); cv.resize(roi, z, new cv.Size(0, 0), k, k, cv.INTER_CUBIC); out.push(...norm(await eng.recognize(z, lang), z.cols, z.rows, 'bottom', f)); roi.delete(); z.delete(); }
  return { card, isCard, lines: out, has: out.some((l) => NUMBER.test(l.text)), footer: out.some((l) => l.y > 0.85 && FOOTER.test(l.text)) };
}
export async function scan(eng, file, lang) {
  const { data, info } = await sharp(file).rotate().removeAlpha().raw().toBuffer({ resolveWithObject: true }), img = new cv.Mat(info.height, info.width, cv.CV_8UC3); img.data.set(data);
  let first, hit; for (const c of quads(img)) { const h = Math.round(Math.max(900, Math.min(1400, c.h))), flat = warp(img, c.q, Math.round(h * 63 / 88), h, cv.INTER_CUBIC), r = await read(eng, flat, lang, true); flat.delete(); if (!r) continue; if (r.has || (eng.fast && r.footer)) { // Fußzeile unten lesbar: Karte sitzt richtig, weitere Ausschnitte bringen nichts
 hit = r; break; } first ??= r; }
  if (!hit) { const whole = await read(eng, img, lang, false); hit = whole.has ? whole : first ?? whole; } img.delete();
  return { width: hit.card.cols, height: hit.card.rows, cardDetected: hit.isCard, lines: hit.lines, rgb: { data: Buffer.from(hit.card.data), width: hit.card.cols, height: hit.card.rows } };
}
