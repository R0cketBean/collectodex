// Erzeugt src/data/japaneseSetProducts.json: Cardmarket-Produkte zu den Karten
// aus src/data/japaneseSetCards.json, für die TCGdex keine Nummern nennt.
//
// Die Produktliste von Cardmarket kennt keine Kartennummern. Sie führt die
// Karten eines Sets aber in der Reihenfolge ihrer Nummern; Fassungen derselben
// Karte (gleiche idMetacard) stehen ebenfalls aufsteigend.
//
// Aufruf:
//   1. https://downloads.s3.cardmarket.com/productCatalog/productList/products_singles_6.json laden
//   2. https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/pokemon_species_names.csv laden
//   3. node scripts/build-jp-set-products.mjs <products_singles_6.json> <pokemon_species_names.csv> [bekannt.json]
//
// bekannt.json ([{ s: Set, l: Nummer, n: Name, cm: idProduct }]) prüft das
// Verfahren an Sets, deren Produkte TCGdex nennt.

import fs from 'node:fs';

const [productFile, namesFile, knownFile] = process.argv.slice(2);
if (!namesFile) throw new Error('Aufruf: node scripts/build-jp-set-products.mjs <products_singles_6.json> <pokemon_species_names.csv> [bekannt.json]');
const CARDS = JSON.parse(fs.readFileSync(new URL('../src/data/japaneseSetCards.json', import.meta.url), 'utf8'));
const OUT = new URL('../src/data/japaneseSetProducts.json', import.meta.url);

/** Set → [Erweiterung bei Cardmarket, Zahl der Karten ohne Geheimkarten]. */
const SETS = {
  CP6: [3989, 87], SM0: [3979, 4], SMP2: [3826, 24], S1W: [3289, 60], S1H: [3294, 60], S1a: [3284, 70],
  S2: [3279, 96], S2a: [3219, 70], S3: [3274, 100], S3a: [3384, 76], S4: [3479, 100], S4a: [3580, 190],
  S5a: [3751, 70], S6a: [4239, 69], S7R: [4330, 67], S8a: [4345, 28], S10b: [4786, 71],
};

const products = JSON.parse(fs.readFileSync(productFile, 'utf8')).products;
const byExpansion = Map.groupBy(products, (p) => p.idExpansion);
const speciesOf = {};
const english = {};
for (const line of fs.readFileSync(namesFile, 'utf8').split('\n')) {
  const [id, lang, name] = line.split(',');
  if (lang === '1' || lang === '11') speciesOf[name] = id;
  if (lang === '9') english[id] = name;
}
const plain = (s) => s.replace(/♀/g, ' f').replace(/♂/g, ' m').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g, '');
const speciesNames = Object.keys(speciesOf).sort((a, b) => b.length - a.length);

const titleOf = (product) => product.name.replace(/\s*[[(].*/, '').trim();
const productById = new Map(products.map((p) => [p.idProduct, p]));
const known = knownFile ? JSON.parse(fs.readFileSync(knownFile, 'utf8')).filter((c) => /^\d+$/.test(c.l)) : [];

/** Trainer und Energien: englische Namen aus Sets, deren Produkte TCGdex nennt (ohne das geprüfte Set). */
const dictionary = (exceptSet) => {
  const votes = {};
  for (const c of known) {
    const product = c.s !== exceptSet && productById.get(c.cm);
    if (product) ((votes[c.n] ??= {})[plain(titleOf(product))] ??= new Set()).add(c.s);
  }
  return Object.fromEntries(Object.entries(votes).map(([name, titles]) => [name, new Set(Object.keys(titles))]));
};
let words = {};
/** Namen, die in keinem Set mit bekannten Produkten vorkommen; von Hand aus der Produktliste. */
const BY_HAND = {
  キャンデラ: 'Candela', スパーク: 'Spark', ブランシェ: 'Blanche', ルアーモジュール: 'Lure Module', ポケストップ: 'PokéStop',
  ファッションモール: 'Shopping Center', トレジャーエネルギー: 'Treasure Energy', カリンの信念: "Karen's Conviction", セイボリー: 'Avery',
  トウキ: 'Brawly', ガラルのむねあて: 'Galarian Chestplate', おむかえちょうちん: 'Welcoming Lantern', やまびこホーン: 'Echoing Horn', ダイ木の丘: 'Dyna Tree Hill',
};

/** Passt der englische Produktname zum japanischen Kartennamen? undefined = unbekannt. */
const nameFits = (name, product) => {
  const found = speciesNames.find((s) => name.includes(s));
  const title = titleOf(product);
  if (!found || /ソウルリンク|エネルギー$/.test(name)) return Object.hasOwn(words, name) ? words[name].has(plain(title)) : undefined;
  const suffix = (s) => /(VMAX|VSTAR|V-UNION|V|GX|EX|BREAK)$/i.exec(s.trim())?.[1].toUpperCase() ?? '';
  return plain(title).includes(plain(english[speciesOf[found]])) && suffix(title) === suffix(name.replace(/ex$/, 'EX'));
};

/** Produkte zu einer Kartenliste (Stelle = Nummer); 0 = nicht eindeutig. */
const assign = (names, expansion, official) => {
  const list = [...(byExpansion.get(expansion) ?? [])].sort((a, b) => a.idProduct - b.idProduct);
  const metacards = [...Map.groupBy(list, (p) => p.idMetacard).values()];
  const result = names.map(() => 0);
  // Grundkarten: die n-te neue Karte der Liste hat die Nummer n. Weicht die Folge
  // ab (Karte fehlt oder ist zusätzlich gelistet), gleicht der Name sie wieder an.
  const base = names.slice(0, official);
  const score = (name, p) => ({ true: 2, false: -9, undefined: 1 })[nameFits(name, p)];
  const isPokemon = (p) => /\[/.test(p.name);
  const cell = (name, p) => (nameFits(name, p) === undefined && isPokemon(p) && !/の化石|化石/.test(name) ? -9 : score(name, p));
  const best = Array.from({ length: base.length + 1 }, () => new Array(metacards.length + 1).fill(0));
  for (let i = base.length - 1; i >= 0; i--)
    for (let j = metacards.length - 1; j >= 0; j--)
      best[i][j] = Math.max(best[i + 1][j], best[i][j + 1], best[i + 1][j + 1] + cell(base[i], metacards[j][0]));
  const groupOf = new Map();
  for (let i = 0, j = 0; i < base.length && j < metacards.length; ) {
    if (best[i][j] === best[i + 1][j + 1] + cell(base[i], metacards[j][0])) {
      result[i] = metacards[j][0].idProduct;
      groupOf.set(base[i], [...(groupOf.get(base[i]) ?? []), metacards[j]]);
      i++;
      j++;
    } else if (best[i][j] === best[i + 1][j]) i++;
    else j++;
  }
  // Unbekannte Namen zählen nur, wenn die Lücke zwischen zwei bestätigten Karten genau aufgeht.
  const position = new Map(metacards.map((g, j) => [g[0].idProduct, j]));
  const anchors = [[-1, -1], ...base.flatMap((name, i) => (result[i] && nameFits(name, metacards[position.get(result[i])][0]) ? [[i, position.get(result[i])]] : [])), [base.length, metacards.length]];
  base.forEach((name, i) => {
    if (!result[i] || anchors.some(([a]) => a === i)) return;
    const right = anchors.findIndex(([a]) => a > i);
    if (anchors[right][0] - anchors[right - 1][0] !== anchors[right][1] - anchors[right - 1][1]) {
      groupOf.delete(name);
      result[i] = 0;
    }
  });
  // Noch offen: Gibt es gleich viele Karten und freie Produkte dieses Namens, gehören sie zusammen.
  const taken = new Set(result);
  for (const name of new Set(base)) {
    const numbers = base.flatMap((n, i) => (n === name ? [i] : []));
    if (numbers.some((i) => result[i])) continue;
    const free = metacards.filter((g) => !taken.has(g[0].idProduct) && nameFits(name, g[0]));
    if (free.length !== numbers.length) continue;
    numbers.forEach((n, k) => (result[n] = free[k][0].idProduct));
    groupOf.set(name, free);
  }
  // Geheimkarten: weitere Fassungen derselben Karte, in Reihenfolge.
  for (const name of new Set(names.slice(official))) {
    const numbers = names.flatMap((n, i) => (i >= official && n === name ? [i] : []));
    const groups = (groupOf.get(name) ?? []).filter((g) => g.length > 1);
    if (groups.length !== 1) continue;
    const extra = groups[0].slice(1);
    if (extra.length >= numbers.length) numbers.forEach((n, k) => (result[n] = extra[k].idProduct));
  }
  return result;
};

if (knownFile) {
  const expansionOf = new Map(products.map((p) => [p.idProduct, p.idExpansion]));
  const sum = { base: [0, 0, 0], secret: [0, 0, 0] };
  for (const [set, all] of Map.groupBy(known, (c) => c.s)) {
    if (!/^(S\d|SM\d)/.test(set)) continue;
    const official = all[0].off;
    const names = [];
    const right = [];
    for (const c of all) [names[c.l - 1], right[c.l - 1]] = [c.n, c.cm];
    if (names.length !== all.length || names.includes(undefined)) continue;
    const votes = Map.groupBy(all.filter((c) => c.cm), (c) => expansionOf.get(c.cm));
    const expansion = [...votes].sort((a, b) => b[1].length - a[1].length)[0]?.[0];
    words = dictionary(set);
    const mine = assign(names, expansion, official);
    const wrong = [];
    mine.forEach((id, i) => {
      const row = i < official ? sum.base : sum.secret;
      row[!id ? 2 : id === right[i] ? 0 : 1]++;
      if (id && id !== right[i]) wrong.push(`${i + 1} ${names[i]}`);
    });
    if (wrong.length) console.log(`  ${set}: abweichend ${wrong.slice(0, 8).join(', ')}${wrong.length > 8 ? ' …' : ''} (${wrong.length})`);
  }
  for (const [kind, [ok, bad, open]] of Object.entries(sum)) console.log(`Prüfung ${kind}: ${ok} richtig, ${bad} abweichend, ${open} offen`);
}

/** Einzelfälle, die sich nicht herleiten lassen (Schreibweise, zusätzliche Fassungen); von Hand abgelesen. */
const PRODUCTS_BY_HAND = {
  CP6: { 41: 562497, 94: 562550, 101: 562557, 102: 562558, 103: 562559 },
  SMP2: { 25: 557168 },
  S3: { 25: 481224 },
  S4a: { 191: 521855, 192: 521860, 195: 521875, 197: 521885 },
  S5a: { 19: 540331, 55: 540361 },
  S10b: { 82: 664706, 89: 664722 },
};

words = { ...dictionary(), ...Object.fromEntries(Object.entries(BY_HAND).map(([name, title]) => [name, new Set([plain(title)])])) };
const result = {};
for (const [set, names] of Object.entries(CARDS)) {
  result[set] = assign(names, ...SETS[set]);
  for (const [number, id] of Object.entries(PRODUCTS_BY_HAND[set] ?? {})) result[set][number - 1] ||= id;
  const open = result[set].flatMap((id, i) => (id ? [] : [`${i + 1} ${names[i]}`]));
  const unproven = result[set].flatMap((id, i) => (id && !nameFits(names[i], productById.get(id)) ? [`${i + 1} ${names[i]} = ${titleOf(productById.get(id))}`] : []));
  if (unproven.length) console.log(`  nur über die Reihenfolge: ${unproven.join(', ')}`);
  console.log(`${set}: ${names.length - open.length}/${names.length}${open.length ? ` offen: ${open.join(', ')}` : ''}`);
}
fs.writeFileSync(OUT, `{\n${Object.entries(result).map(([s, ids]) => `${JSON.stringify(s)}: ${JSON.stringify(ids)}`).join(',\n')}\n}\n`);
