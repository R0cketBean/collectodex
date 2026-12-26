// Aufruf: tsx run.ts <engine|mac> <shard i/n> [Filter]; schreibt out/<engine>-<i>.jsonl (nur Text und Bild-Fingerabdruck, keine Bilder).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import sharp from 'sharp';
import { encodeFingerprint, fingerprint } from '../../src/utils/imageFingerprint';
const [engine, shard = '0/1', filter = ''] = process.argv.slice(2); const [i, n] = shard.split('/').map(Number);
const cards = JSON.parse(readFileSync('cards.json', 'utf8')); mkdirSync('out', { recursive: true });
const print = async (s: sharp.Sharp) => { const { data } = await s.resize(252, 352, { fit: 'fill' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); return encodeFingerprint(fingerprint(data, 252, 352)); };
let run: (f: string, l: string) => Promise<any>, close = () => {};
if (engine === 'mac') {
  const p = spawn('../../native/bin/card-ocr', ['--serve'], { stdio: ['pipe', 'pipe', 'inherit'] }), it = createInterface({ input: p.stdout })[Symbol.asyncIterator](); await it.next();
  run = async (f, l) => { p.stdin.write(JSON.stringify({ image: f, preview: 'out/p.jpg', lang: l === 'ja' ? 'ja' : undefined }) + '\n'); const r = JSON.parse((await it.next()).value); if (r.error) throw new Error(r.error); return { ...r, img: () => print(sharp(readFileSync('out/p.jpg'))) }; }; close = () => p.stdin.end();
} else {
  const { ENGINES } = await import('./engines.mjs'), { scan } = await import('./scan.mjs'); const e: any = await (ENGINES as any)[engine]();
  run = async (f, l) => { const r: any = await scan(e, f, l); return { ...r, img: () => print(sharp(r.rgb.data, { raw: { width: r.rgb.width, height: r.rgb.height, channels: 3 } })) }; }; close = () => e.close?.();
}
const out: string[] = []; let warm = false;
for (const [k, c] of cards.entries()) { if (k % n !== i || (process.env.NUR && c.lang !== process.env.NUR)) continue; for (const v of ['sauber', 'foto', 'hart']) {
  const f = `data/${String(k).padStart(2, '0')}-${v}.jpg`; if (filter && !f.includes(filter)) continue;
  if (!warm) { await run(f, c.lang).catch(() => {}); warm = true; }
  const t = performance.now(); try { const r = await run(f, c.lang), ms = performance.now() - t; out.push(JSON.stringify({ k, v, ms: Math.round(ms), card: r.cardDetected, lines: r.lines, fp: await r.img() })); } catch (e) { out.push(JSON.stringify({ k, v, error: String(e), lines: [] })); }
} }
writeFileSync(`out/${engine}-${i}${process.env.NUR ? { de: 0, en: 1, ja: 2 }[process.env.NUR] : ''}.jsonl`, out.join('\n') + '\n'); await close(); console.log(engine, shard, out.length, 'Bilder'); process.exit(0);
