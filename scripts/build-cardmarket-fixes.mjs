// Erzeugt src/data/cardmarketFixes.json: Karten, denen TCGdex ein falsches
// Cardmarket-Produkt zuordnet (z. B. Ponita 72 aus „Arceus“ das der seltenen
// Shiny-Ponita SH11). Verglichen werden Name und Attacken jeder englischen Karte
// mit der Produktliste, die Cardmarket als Datei bereitstellt.
//
// Aufruf:
//   1. https://downloads.s3.cardmarket.com/productCatalog/productList/products_singles_6.json laden
//   2. node scripts/build-cardmarket-fixes.mjs <products_singles_6.json> [karten-cache.json]
//
// Ergebnis je Karte: [falsche Nummer, richtige Nummer]; 0 = richtige unbekannt.
// Die App greift nur ein, solange TCGdex noch die falsche Nummer liefert.

import fs from 'node:fs';

const API = 'https://api.tcgdex.net/v2/en';
const OUT = new URL('../src/data/cardmarketFixes.json', import.meta.url);
const [productFile, cacheFile] = process.argv.slice(2);
if (!productFile) throw new Error('Aufruf: node scripts/build-cardmarket-fixes.mjs <products_singles_6.json> [karten-cache.json]');

// --- Daten laden ------------------------------------------------------------

const getJson = async (url) => {
  for (let i = 0; ; i++) {
    try {
      const response = await fetch(url);
      if (response.ok) return await response.json();
      if (i >= 3) throw new Error(`${response.status} ${url}`);
    } catch (error) {
      if (i >= 3) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, 800 * (i + 1)));
  }
};

const mapLimit = async (items, limit, fn) => {
  const out = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: limit }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    })
  );
  return out;
};

const loadCards = async () => {
  if (cacheFile && fs.existsSync(cacheFile)) return JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
  // Pokémon TCG Pocket ist rein digital und hat keine Cardmarket-Produkte.
  const pocket = new Set((await getJson(`${API}/series/tcgp`)).sets.map((s) => s.id));
  const cards = [];
  for (const { id } of await getJson(`${API}/sets`)) {
    if (pocket.has(id)) continue;
    const set = await getJson(`${API}/sets/${encodeURIComponent(id)}`);
    const details = await mapLimit(set.cards ?? [], 8, (c) => getJson(`${API}/cards/${encodeURIComponent(c.id)}`));
    for (const c of details) {
      cards.push({
        set: id,
        id: c.id,
        localId: c.localId,
        name: c.name,
        att: (c.attacks ?? []).map((a) => a.name).filter(Boolean),
        abl: (c.abilities ?? []).map((a) => a.name).filter(Boolean),
        cm: c.pricing?.cardmarket?.idProduct ?? null,
      });
    }
  }
  if (cacheFile) fs.writeFileSync(cacheFile, JSON.stringify(cards));
  return cards;
};

// --- Vergleich --------------------------------------------------------------

const plain = (s) =>
  s
    .replace(/δ/g, ' delta')
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
const baseName = (s) => plain(s.replace(/\[.*?\]|\(.*?\)/g, '')).replace('impostor', 'imposter');
const SUFFIXES = ['ex', 'gx', 'break', 'e4', 'gl', 'g', 'fb', 'c', '4'];
const withoutBasic = (s) => s.replace(/^basic/, '');

const distance = (a, b) => {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
};
const similar = (a, b) => a === b || distance(a, b) <= 0.2 * Math.max(a.length, b.length);

/** „Ponyta Lv.13 [Tackle | Stomp]“ → Name „ponyta“, Attacken {tackle, stomp}. */
const parseProduct = (p) => {
  const moves = p.name.match(/\[([^[\]]{2,})\]\s*(\(.*\))?$/);
  const name = (moves ? p.name.slice(0, moves.index) : p.name).replace(/Lv\.(?!X)\w+/, '');
  return { id: p.idProduct, expansion: p.idExpansion, name: baseName(name), moves: new Set(moves ? moves[1].split('|').map(plain).filter(Boolean) : []) };
};

const sameName = (card, product) =>
  product.name === card.base || SUFFIXES.some((s) => card.base.endsWith(s) && card.base.slice(0, -s.length) === product.name);

const overlap = (a, b) => [...a].filter((x) => [...b].some((y) => similar(x, y))).length;

/** 'same' | 'some' | 'none' | 'unknown' */
const compareMoves = (card, product) => {
  if (!card.moves.size || !product.moves.size) return 'unknown';
  const n = overlap(card.moves, product.moves);
  if (n === card.moves.size && n === product.moves.size) return 'same';
  return n ? 'some' : 'none';
};

const numberOf = (card) => {
  const m = card.localId.match(/^(\D*)(\d+)(.*)$/);
  return m ? { prefix: m[1], n: Number(m[2]), rest: m[3] } : { prefix: card.localId, n: 0, rest: '' };
};
const byNumber = (a, b) => {
  const [x, y] = [numberOf(a), numberOf(b)];
  return x.prefix.localeCompare(y.prefix) || x.n - y.n || x.rest.localeCompare(y.rest);
};

const groupBy = (items, key) => {
  const groups = new Map();
  for (const item of items) groups.set(key(item), [...(groups.get(key(item)) ?? []), item]);
  return groups;
};

const products = JSON.parse(fs.readFileSync(productFile, 'utf8')).products.map(parseProduct);
const productById = new Map(products.map((p) => [p.id, p]));
const byExpansion = groupBy(products, (p) => p.expansion);
const cards = (await loadCards())
  .filter((c) => c.cm && productById.has(c.cm))
  .map((c) => ({ ...c, base: baseName(c.name), moves: new Set([...c.att, ...c.abl].map(plain)), product: productById.get(c.cm) }));
const bySet = groupBy(cards, (c) => c.set);
const byProduct = groupBy(cards, (c) => c.cm);
const shared = (c) => byProduct.get(c.cm).length > 1;

// Gehört das Produkt erkennbar zu einer anderen Karte desselben Sets?
const belongsToOther = (card) =>
  bySet.get(card.set).some((o) => {
    if (o === card || o.base === card.base && compareMoves(o, card) === 'same') return false;
    const moves = compareMoves(o, card.product);
    const name = sameName(o, card.product) || withoutBasic(o.base) === withoutBasic(card.product.name);
    return name && (moves === 'same' || (moves === 'unknown' && !o.moves.size && !card.product.moves.size));
  });
const fits = (card) =>
  sameName(card, card.product) ? compareMoves(card, card.product) !== 'none' : compareMoves(card, card.product) === 'same' || withoutBasic(card.base) === withoutBasic(card.product.name);

const suspicious = new Set(cards.filter((c) => shared(c) || (!fits(c) && belongsToOther(c))));
const trusted = new Set(cards.filter((c) => !suspicious.has(c)).map((c) => c.cm));

const fixed = new Map();
for (const [set, all] of bySet) {
  const inSet = all.filter((c) => suspicious.has(c));
  if (!inSet.length) continue;
  // Cardmarket-Erweiterung(en) des Sets: wo die passenden Karten liegen.
  const votes = groupBy(all.filter((c) => fits(c)), (c) => c.product.expansion);
  const total = all.filter((c) => fits(c)).length;
  const expansions = [...votes].filter(([, v]) => v.length >= 3 || v.length >= 0.3 * total).map(([e]) => e);
  const free = expansions.flatMap((e) => byExpansion.get(e)).filter((p) => !trusted.has(p.id));
  // Bei Promos und Themendecks gibt es viele gleich lautende Produkte: dort nur Eindeutiges.
  const promo = /p$|^20\d\dswsh$|^tk-/.test(set);

  for (const group of groupBy(inSet, (c) => `${c.base}|${[...c.moves].sort()}`).values()) {
    group.sort(byNumber);
    const named = free.filter((p) => sameName(group[0], p));
    let found = named.filter((p) =>
      group[0].moves.size ? compareMoves(group[0], p) === 'same' : !p.moves.size
    );
    if (!found.length && group[0].moves.size) {
      const score = (p) => overlap(group[0].moves, p.moves) / new Set([...group[0].moves, ...p.moves]).size;
      const best = Math.max(0, ...named.map(score));
      if (best >= 0.5) found = named.filter((p) => score(p) === best);
    }
    found.sort((a, b) => a.id - b.id);
    // Spätere Sonderdrucke haben viel höhere Nummern als das Set selbst.
    const n = group.length;
    if (!promo && group[0].moves.size && found.length > n && found[n].id - found[n - 1].id > 1000 && found[n - 1].id - found[0].id < 1000)
      found = found.slice(0, n);
    // Gleich lautende Karten stehen bei Cardmarket in der Reihenfolge der Kartennummern.
    const ordered = n === 1 || (new Set(group.map((c) => numberOf(c).prefix)).size === 1 && new Set(found.map((p) => p.expansion)).size === 1);
    group.forEach((c, i) => fixed.set(c, found.length === n && ordered ? found[i].id : 0));
  }
}

// Eine Nummer darf am Ende nur einmal vergeben sein.
const used = groupBy([...fixed].filter(([, id]) => id), ([, id]) => id);
const result = {};
for (const c of [...fixed.keys()].sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }))) {
  const id = fixed.get(c);
  const right = id && used.get(id).length === 1 ? id : 0;
  if (right !== c.cm) result[c.id] = [c.cm, right];
}

const lines = Object.entries(result).map(([id, pair]) => `  ${JSON.stringify(id)}: ${JSON.stringify(pair)}`);
fs.writeFileSync(OUT, `{\n${lines.join(',\n')}\n}\n`);
const open = Object.values(result).filter(([, right]) => !right).length;
console.log(`${cards.length} Karten verglichen, ${lines.length} falsch zugeordnet: ${lines.length - open} berichtigt, ${open} unklar`);
