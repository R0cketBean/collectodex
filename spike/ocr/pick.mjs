// Zieht die Testkarten einmalig (fester Startwert) und legt sie in cards.json ab.
import { writeFileSync } from 'node:fs';
let s = 20261226; const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const api = (p) => fetch(`https://api.tcgdex.net/v2/${p}`).then((r) => r.json());
const plan = [['de', 2010, 2013, 10], ['de', 2014, 2019, 10], ['de', 2020, 2026, 10], ['en', 1999, 2003, 8], ['en', 2004, 2010, 7], ['en', 2011, 2019, 6], ['en', 2020, 2026, 9], ['ja', 2022, 2023, 15], ['ja', 2024, 2026, 15]];
const out = [];
for (const lang of ['de', 'en', 'ja']) {
  const briefs = await api(`${lang}/sets`); const sets = [];
  for (let i = 0; i < briefs.length; i += 8) sets.push(...await Promise.all(briefs.slice(i, i + 8).map((b) => api(`${lang}/sets/${b.id}`).catch(() => null))));
  for (const [l, a, b, n] of plan.filter((p) => p[0] === lang)) {
    const pool = sets.filter((x) => { const y = +(x?.releaseDate ?? '0').slice(0, 4); return x?.serie?.id !== 'tcgp' && y >= a && y <= b && x.cards.some((c) => c.image); }).sort((x, y) => x.id.localeCompare(y.id));
    const used = new Set();
    for (let k = 0; k < n; ) {
      const set = pool[Math.floor(rnd() * pool.length)]; if (used.has(set.id) && used.size < pool.length) continue;
      used.add(set.id); const cards = set.cards.filter((c) => c.image); const c = cards[Math.floor(rnd() * cards.length)];
      out.push({ id: c.id, lang: l, era: `${a}-${b}`, name: c.name, localId: c.localId, official: set.cardCount.official, image: c.image }); k++;
    }
  }
}
writeFileSync('cards.json', '[\n' + out.map((c) => JSON.stringify(c)).join(',\n') + '\n]\n'); console.log(out.length);
