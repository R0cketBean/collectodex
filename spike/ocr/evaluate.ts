// Bewertet out/*.jsonl mit dem echten Zuordnungscode der App. Aufruf: tsx evaluate.ts [engine …] [--fehler]
import { readFileSync, readdirSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { isConfident, parseScan } from '../../src/utils/cardScan';
import { findScanCandidates, tcgdexSource } from '../../src/services/cardScan';
import { createVisualMatcher, memoryCache } from '../../src/services/imageMatch';
import { decodeFingerprint, fingerprint } from '../../src/utils/imageFingerprint';
const args = process.argv.slice(2), show = args.includes('--fehler'), want = args.filter((a) => !a.startsWith('--')); mkdirSync('data/cache', { recursive: true });
const real = globalThis.fetch, inflight = new Map<string, Promise<Buffer | null>>();
const cached = (url: string) => { let p = inflight.get(url); if (!p) { const f = `data/cache/${createHash('sha1').update(url).digest('hex')}`; p = (async () => { if (existsSync(f)) { const b = readFileSync(f); return b.length ? b : null; } for (let t = 0; t < 4; t++) { try { const r = await real(url); if (r.ok) { const b = Buffer.from(await r.arrayBuffer()); writeFileSync(f, b); return b; } if (r.status === 404) { writeFileSync(f, ''); return null; } } catch {} await new Promise((r) => setTimeout(r, 1000 * (t + 1))); } throw new Error('Netz: ' + url); })(); inflight.set(url, p); } return p; };
globalThis.fetch = (async (u: any) => { const b = await cached(String(u)); return b ? new Response(new Uint8Array(b)) : new Response('', { status: 404 }); }) as any;
const cards = JSON.parse(readFileSync('cards.json', 'utf8')), cache = memoryCache(), src: any = { de: tcgdexSource('de'), en: tcgdexSource('en'), ja: tcgdexSource('ja') };
const fpOf = async (own: string, url: string) => { if (url === 'scan') return decodeFingerprint(own)!; const b = await cached(url); if (!b) throw new Error('404'); const { data } = await sharp(b).resize(252, 352, { fit: 'fill' }).flatten({ background: '#fff' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); return fingerprint(data, 252, 352); };
const files = readdirSync('out').filter((f) => f.endsWith('.jsonl')), engines = [...new Set(files.map((f) => f.replace(/-\d+\.jsonl$/, '')))].filter((e) => !want.length || want.includes(e));
const pct = (a: number, b: number) => (b ? (100 * a / b).toFixed(0) + '%' : '-').padStart(5); const table: any = {};
for (const e of engines) {
  const rows = files.filter((f) => f.replace(/-\d+\.jsonl$/, '') === e).flatMap((f) => readFileSync('out/' + f, 'utf8').trim().split('\n').map((l) => JSON.parse(l))); const res: any[] = []; let next = 0;
  await Promise.all(Array.from({ length: 6 }, async () => { while (next < rows.length) { const r = rows[next++], c = cards[r.k], info = parseScan(args.includes('--leerzeichen') ? r.lines.map((l: any) => ({ ...l, text: l.text.replace(/(^|[^A-Za-z0-9])([A-Z][A-Z0-9]{1,3}[a-z]?)(DE|EN|FR|IT|ES|PT|NL)(?![A-Za-z])/, '$1$2 $3') })) : r.lines); const vis = r.fp ? createVisualMatcher('scan', c.lang, { cache, fingerprintOf: (u) => fpOf(r.fp, u) }) : undefined;
    const found = await findScanCandidates(info, src[c.lang], vis), top = found.candidates[0], ok = top?.cardId === c.id, sure = isConfident(found.candidates), ref = String(c.localId).replace(/^0+/, '').toUpperCase(); res.push({ ...r, c, ok, sure, num: (info.number ?? '').toUpperCase() === ref, top: top?.cardId, info }); } }));
  const line = (label: string, x: any[]) => `${label.padEnd(16)} n=${String(x.length).padStart(3)} Platz1 ${pct(x.filter((r) => r.ok).length, x.length)}  sicher+richtig ${pct(x.filter((r) => r.ok && r.sure).length, x.length)}  sicher+FALSCH ${String(x.filter((r) => !r.ok && r.sure).length).padStart(2)}  Nummer ${pct(x.filter((r) => r.num).length, x.length)}  Karte ${pct(x.filter((r) => r.card).length, x.length)}`;
  const ms = res.filter((r) => r.ms).map((r) => r.ms).sort((a, b) => a - b); console.log(`\n### ${e}  Zeit Median ${ms[ms.length >> 1]} ms, 95% ${ms[Math.floor(ms.length * 0.95)]} ms, Fehler ${res.filter((r) => r.error).length}`);
  console.log(line('alle', res)); for (const l of ['de', 'en', 'ja']) console.log(line(l, res.filter((r) => r.c.lang === l))); for (const v of ['sauber', 'foto', 'hart']) console.log(line(v, res.filter((r) => r.v === v))); for (const a of [...new Set(cards.map((c: any) => c.lang + ' ' + c.era))] as string[]) console.log(line(a, res.filter((r) => r.c.lang + ' ' + r.c.era === a)));
  if (show) for (const r of res.filter((r) => !r.ok).sort((a, b) => a.k - b.k)) console.log(`  ${r.k}-${r.v} ${r.c.id} ${r.c.name} | gelesen ${JSON.stringify(r.info)} -> ${r.top}${r.sure ? ' SICHER' : ''} Karte=${r.card} ${r.error ?? ''}`);
  table[e] = res.map((r) => ({ k: r.k, v: r.v, ok: r.ok, sure: r.sure, top: r.top, ms: r.ms }));
}
writeFileSync('out/summary.json', JSON.stringify(table)); process.exit(0);
