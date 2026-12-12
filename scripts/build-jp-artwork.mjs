// Ersatzbilder für japanische Karten: TCGdex hat nur für rund ein Drittel ein
// Bild. Die meisten Motive gibt es auch auf Englisch, und dafür liegen Bilder
// vor. Dieses Skript ordnet jeder japanischen Karte OHNE eigenes Bild die
// englische Karte mit demselben Motiv zu → src/data/jpArtwork.json.
//
// Regeln (lieber kein Bild als ein falsches):
// 1. Pokémon: Pokédex-Nummer, Illustrator, KP und Schaden stimmen überein, und
//    es gibt auf beiden Seiten genau eine solche Karte.
// 2. Mehrere solche Karten (normal und Full Art vom selben Illustrator): nur im
//    englischen Partner-Set und nach „über der Set-Größe“ getrennt eindeutig.
// 3. Trainer und Energien: Kategorie und Illustrator im Partner-Set eindeutig.
// Partner-Sets ergeben sich aus den Treffern von Regel 1. Sammelsets mit
// Karten aus vielen englischen Sets haben keinen klaren Partner; dort gelten 2
// und 3 nicht (beim Prüfen kamen falsche Motive heraus).
//
// Geprüft am 2026-12-12 an Karten, für die es beide Bilder gibt, mit dem
// Fingerabdruck aus src/utils/imageFingerprint.ts: 743 von 746 Paaren mit
// Abstand ≤ 0,13 (gleiches Motiv), die übrigen drei bei höchstens 0,15.
//
// Aufruf (bei neuen japanischen Sets wiederholen):
//   node scripts/build-jp-artwork.mjs

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const API = 'https://api.tcgdex.net/v2';
const ASSETS = 'https://assets.tcgdex.net/en/';
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'data', 'jpArtwork.json');
const FIELDS = 'id localId image illustrator hp dexId category attacks{damage} set{id}';

const request = async (url, init, tries = 4) => {
  for (let i = 0; ; i++) {
    try {
      const res = await fetch(url, init);
      if (!res.ok) throw new Error(`${res.status} ${url}`);
      return await res.json();
    } catch (error) {
      if (i + 1 >= tries) throw error;
      await new Promise((r) => setTimeout(r, 1000 * (i + 1)));
    }
  }
};

const cardsOfSet = async (lang, setId) => {
  const query = `{ cards(filters:{id:"${setId}-"}) @locale(lang:"${lang}") { ${FIELDS} } }`;
  const body = await request(`${API}/graphql`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query }),
  });
  return (body.data?.cards ?? []).filter((c) => c?.set.id === setId);
};

/** Alle Karten einer Sprache; `secret`: Nummer über der offiziellen Set-Größe. */
const load = async (lang, skip) => {
  const sets = (await request(`${API}/${lang}/sets`)).filter((s) => !skip.has(s.id));
  const result = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (next < sets.length) {
        const set = sets[next++];
        const official = set.cardCount?.official || 0;
        for (const c of await cardsOfSet(lang, set.id)) {
          result.push({ ...c, secret: /^\d+$/.test(c.localId) && official > 0 && Number(c.localId) > official });
        }
      }
    })
  );
  return result;
};

const norm = (s) => (s ?? '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const pokemonKey = (c) =>
  c.category === 'Pokemon' && c.illustrator && c.dexId?.length
    ? [c.dexId.join('+'), norm(c.illustrator), c.hp, (c.attacks ?? []).map((a) => String(a.damage ?? '').replace(/\D/g, '')).join('/')].join('|')
    : null;
const otherKey = (c) =>
  c.category && c.category !== 'Pokemon' && c.illustrator
    ? [c.set.id, c.category, norm(c.illustrator), c.secret].join('|')
    : null;
const groupBy = (cards, keyOf) => {
  const map = new Map();
  for (const c of cards) {
    const key = keyOf(c);
    if (key) map.set(key, [...(map.get(key) ?? []), c]);
  }
  return map;
};

// Karten aus TCG Pocket (Handyspiel) zeigen teils andere Ausschnitte.
const pocket = new Set((await request(`${API}/en/series/tcgp`)).sets.map((s) => s.id));
const ja = await load('ja', pocket);
const en = (await load('en', pocket)).filter((c) => c.image?.startsWith(ASSETS));
console.log(`${ja.length} japanische und ${en.length} englische Karten (mit Bild) geladen`);

const jaPokemon = groupBy(ja, pokemonKey);
const enPokemon = groupBy(en, pokemonKey);
const jaOther = groupBy(ja, otherKey);
const enOther = groupBy(en, otherKey);

const siblingsOf = (c) => jaPokemon.get(pokemonKey(c)).filter((x) => x.set.id === c.set.id);

const votes = new Map();
for (const c of ja) {
  const twins = enPokemon.get(pokemonKey(c));
  if (twins?.length !== 1) continue;
  const v = votes.get(c.set.id) ?? new Map();
  votes.set(c.set.id, v.set(twins[0].set.id, (v.get(twins[0].set.id) ?? 0) + 1));
}
/** Englisches Partner-Set, wenn mindestens `share` der eindeutigen Treffer dort liegen. */
const partnerOf = (setId, share) => {
  const list = [...(votes.get(setId) ?? [])].sort((a, b) => b[1] - a[1]);
  const total = list.reduce((sum, [, n]) => sum + n, 0);
  return total >= 8 && list[0][1] / total >= share ? list[0][0] : null;
};

const twinOf = (c) => {
  if (pokemonKey(c)) {
    const twins = enPokemon.get(pokemonKey(c)) ?? [];
    const siblings = siblingsOf(c);
    if (twins.length === 1 && siblings.length === 1) return twins[0];
    const partner = partnerOf(c.set.id, 0.8);
    const same = twins.filter((e) => e.set.id === partner && e.secret === c.secret);
    return same.length === 1 && siblings.filter((x) => x.secret === c.secret).length === 1 ? same[0] : null;
  }
  const key = otherKey(c);
  const partner = key && partnerOf(c.set.id, 0.9);
  if (!partner || jaOther.get(key).length !== 1) return null;
  const same = enOther.get(otherKey({ ...c, set: { id: partner } })) ?? [];
  return same.length === 1 ? same[0] : null;
};

const table = {};
let count = 0;
const missing = ja.filter((c) => !c.image);
for (const c of missing) {
  const twin = twinOf(c);
  if (!twin) continue;
  (table[c.set.id] ??= {})[c.localId] = twin.image.slice(ASSETS.length);
  count++;
}
const byName = ([a], [b]) => a.localeCompare(b, 'en', { numeric: true });
const lines = Object.entries(table)
  .sort(byName)
  .map(([set, cards]) => `${JSON.stringify(set)}:${JSON.stringify(Object.fromEntries(Object.entries(cards).sort(byName)))}`);
fs.writeFileSync(OUT, `{\n${lines.join(',\n')}\n}\n`);
console.log(`${count} von ${missing.length} Karten ohne Bild zugeordnet → ${path.relative(process.cwd(), OUT)}`);
