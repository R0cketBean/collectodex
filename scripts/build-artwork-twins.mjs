// Ersatzbilder mit demselben Motiv → src/data/artworkTwins.json.
//
// Für jede Karte, die in keiner Quelle ein eigenes Bild hat, sucht das Skript
// eine Karte mit demselben Motiv (lieber kein Bild als ein falsches):
// 1. Nachdruck in derselben Sprache: Name, Illustrator, KP, Attacken und
//    Schaden gleich, gleiche Kartengestaltung, keine Sonderfassungen (ex, GX,
//    V, Karten über der Set-Größe) – die gibt es oft in zweiter Zeichnung.
// 2. Japanisch → Englisch: Pokédex-Nummer, Illustrator, KP und Schaden gleich
//    und eindeutig, sonst im englischen Partner-Set eindeutig. Partner-Sets
//    ergeben sich aus den eindeutigen Treffern.
// 3. Japanische Sets bis 2006 (ohne Illustrator): Pokédex-Nummer, KP und
//    Schaden im zugehörigen englischen Set; Trainer und Energien über die
//    Namensliste jp-vintage-trainers.mjs.
//    Regenbogen-Fassungen: Pokédex-Nummern, KP, Schaden und Seltenheit.
// 4. Basis-Energien der Trainer Kits: dieselbe Energie aus dem Hauptset.
// Kommen mehrere Karten infrage, müssen alle dasselbe Motiv zeigen (Fingerabdruck
// aus src/utils/imageFingerprint.ts, Abstand ≤ 0,13), sonst bleibt die Lücke.
//
// Zum Schluss prüft das Skript die Regeln 1 bis 3 an Karten, die beide Bilder
// haben, und nennt die Trefferquote. Braucht Google Chrome (wie die
// Screenshots). Aufruf, bei neuen Sets wiederholen:
//   node scripts/build-artwork-twins.mjs

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripTypeScriptTypes } from 'node:module';
import puppeteer from 'puppeteer-core';
import { createServer } from 'vite';
import { VINTAGE_SETS, VINTAGE_TRAINERS } from './jp-vintage-trainers.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'src/data/artworkTwins.json');
const API = 'https://api.tcgdex.net/v2';
const PTCG_DATA = 'https://raw.githubusercontent.com/PokemonTCG/pokemon-tcg-data/master/cards/en';
const CHROME = process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const SAME_MOTIF = 0.13;
const FIELDS = 'id localId name image illustrator hp dexId category rarity attacks{name damage} set{id}';

// --- Abruf -----------------------------------------------------------------

const retry = async (fn, tries = 5) => {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (error) {
      if (i + 1 >= tries) throw error;
      await new Promise((r) => setTimeout(r, 500 * 2 ** i));
    }
  }
};
const json = (url, init) =>
  retry(async () => {
    const res = await fetch(url, init);
    if (!res.ok) throw new Error(`${res.status} ${url}`);
    return res.json();
  });
const pool = async (items, limit, fn) => {
  let next = 0;
  await Promise.all(Array.from({ length: limit }, async () => {
    while (next < items.length) await fn(items[next++]);
  }));
};
// Zwischenspeicher für wiederholte Läufe am selben Tag (ARTWORK_CACHE=<Datei>).
const CACHE = process.env.ARTWORK_CACHE;
const known = new Map(CACHE && fs.existsSync(CACHE) ? JSON.parse(fs.readFileSync(CACHE, 'utf8')) : []);
/** Gibt es das Bild? 404 heißt nein; andere Fehler werden wiederholt und brechen am Ende ab. */
const exists = (url) => {
  if (!known.has(url)) {
    known.set(url, retry(async () => {
      const res = await fetch(url, { method: 'HEAD' });
      if (res.ok) return (res.headers.get('content-type') ?? '').startsWith('image');
      if (res.status === 404 || res.status === 403) return false;
      throw new Error(`${res.status} ${url}`);
    }));
  }
  return known.get(url);
};

// Der App-Code selbst sagt, welche Adressen er versucht.
const vite = await createServer({ root: ROOT, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
const { ownCardImageSources } = await vite.ssrLoadModule('/src/services/tcgdex.ts');
const { fingerprintDistance } = await vite.ssrLoadModule('/src/utils/imageFingerprint.ts');

const loadCards = async (lang) => {
  const pocket = new Set((await json(`${API}/en/series/tcgp`)).sets.map((s) => s.id));
  const sets = (await json(`${API}/${lang}/sets`)).filter((s) => !pocket.has(s.id));
  const serie = {};
  await pool(await json(`${API}/${lang}/series`), 6, async (s) => {
    for (const x of (await json(`${API}/${lang}/series/${encodeURIComponent(s.id)}`)).sets ?? []) serie[x.id] = s.id;
  });
  const cards = [];
  await pool(sets, 8, async (set) => {
    const query = `{ cards(filters:{id:"${set.id}-"}) @locale(lang:"${lang}") { ${FIELDS} } }`;
    const body = await json(`${API}/graphql`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query }) });
    const found = (body.data?.cards ?? []).filter((c) => c?.set.id === set.id);
    // Für einzelne Sets liefert die Sammelabfrage nichts oder nur einen Teil; der Rest kommt Karte für Karte.
    if (found.length < (set.cardCount?.total ?? 0) || found.length === 0) {
      const have = new Set(found.map((c) => c.id));
      const brief = (await json(`${API}/${lang}/sets/${encodeURIComponent(set.id)}`)).cards ?? [];
      await pool(brief.filter((c) => !have.has(c.id)), 8, async (c) => found.push(await json(`${API}/${lang}/cards/${encodeURIComponent(c.id)}`)));
    }
    const official = set.cardCount?.official || 0;
    for (const c of found) {
      cards.push({ ...c, lang, serie: serie[set.id], secret: /^\d+$/.test(c.localId) && official > 0 && Number(c.localId) > official });
    }
  });
  await pool(cards, 40, async (c) => {
    for (const s of ownCardImageSources(lang, { image: c.image ?? undefined, localId: c.localId }, c.set.id)) {
      if (await exists(s.url)) return void (c.url = s.url);
    }
  });
  return cards;
};

const [ja, en] = await Promise.all([loadCards('ja'), loadCards('en')]);
if (CACHE) fs.writeFileSync(CACHE, JSON.stringify(await Promise.all([...known].map(async ([url, ok]) => [url, await ok]))));
for (const [name, cards] of [['japanisch', ja], ['englisch', en]]) {
  console.log(`${name}: ${cards.length} Karten, ${cards.filter((c) => !c.url).length} ohne eigenes Bild`);
}

// --- Fingerabdrücke ---------------------------------------------------------

const prints = new Map();
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true });
const moduleCode = stripTypeScriptTypes(fs.readFileSync(path.join(ROOT, 'src/utils/imageFingerprint.ts'), 'utf8'));
const pages = await Promise.all([1, 2, 3, 4].map(async () => {
  const page = await browser.newPage();
  await page.addScriptTag({ type: 'module', content: `${moduleCode};window.fingerprint = fingerprint;` });
  await page.waitForFunction('window.fingerprint');
  return page;
}));
const loadPrints = async (cards) => {
  const urls = [...new Set(cards.map((c) => c.url))].filter((u) => !prints.has(u));
  let next = 0;
  await Promise.all(pages.map(async (page) => {
    while (next < urls.length) {
      const part = urls.slice(next, (next += 40));
      const result = await page.evaluate((list) => Promise.all(list.map(async (u) => {
        try {
          const image = await createImageBitmap(await (await fetch(u)).blob());
          const ctx = new OffscreenCanvas(252, 352).getContext('2d');
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, 0, 252, 352);
          ctx.drawImage(image, 0, 0, 252, 352);
          return [...window.fingerprint(ctx.getImageData(0, 0, 252, 352).data, 252, 352)];
        } catch {
          return null;
        }
      })), part);
      part.forEach((u, i) => prints.set(u, result[i] && Int8Array.from(result[i])));
    }
  }));
};
const distance = (a, b) => {
  if (a.url === b.url) return 0;
  const [x, y] = [prints.get(a.url), prints.get(b.url)];
  return x && y ? fingerprintDistance(x, y) : Infinity;
};

// --- Regeln ------------------------------------------------------------------

const norm = (s) => (s ?? '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
// Neuen Sets fehlen anfangs die Pokédex-Nummern (Delta Reign); der Name ergänzt sie.
const plainName = (c) => norm(c.name.replace(/^(Mega|M) /, '').replace(/[ -](ex|GX|V|VMAX|VSTAR)$/i, '').replace(/ex$/, ''));
for (const cards of [ja, en]) {
  const dexByName = new Map(cards.filter((c) => c.dexId?.length === 1).map((c) => [plainName(c), c.dexId]));
  for (const c of cards) if (c.category === 'Pokemon' && !c.dexId?.length) c.dexId = dexByName.get(plainName(c)) ?? c.dexId;
}
const attacks = (c) => (c.attacks ?? []).map((a) => norm(a?.name)).join('/');
const damage = (c) => (c.attacks ?? []).map((a) => String(a?.damage ?? '').replace(/\D/g, '')).join('/');
/** Kartengestaltung: seit Karmesin & Purpur einheitlich, davor je Serie. */
const era = (c) => {
  // McDonald’s-Kollektionen („2018sm“) und Trainer Kits („tk-xy-p“) stehen bei TCGdex in eigenen Serien.
  const serie = /^20\d\d([a-z]+)$/.exec(c.set.id)?.[1] ?? /^tk-([a-z]+)-/.exec(c.set.id)?.[1] ?? (c.set.id === 'mfb' ? 'sv' : c.serie);
  return /^(M|SV|me|sv)$/.test(serie ?? '') ? 'heute' : serie === 'hs' ? 'hgss' : serie;
};
const special = (c) =>
  c.secret ||
  /(ex|GX|V|VMAX|VSTAR|V-UNION|LV\.X|BREAK|LEGEND)$/i.test(c.name.trim()) ||
  /prime|lv\.|ultra|hyper|secret|shiny|illustration/i.test(c.rarity ?? '') ||
  /^\d+[ab]$/.test(c.localId);
const groupBy = (cards, keyOf) => {
  const map = new Map();
  for (const c of cards) {
    const key = keyOf(c);
    if (key) map.set(key, [...(map.get(key) ?? []), c]);
  }
  return map;
};

const isPromo = (c) => /p$|-P$/.test(c.set.id);
const reprintKey = (c) =>
  // Englische Promos und Items der Serie Sonne & Mond haben oft eine neue Zeichnung.
  c.illustrator && !special(c) && !(c.lang === 'en' && isPromo(c)) && !(c.category === 'Trainer' && era(c)?.toUpperCase() === 'SM')
    ? [c.lang, era(c), c.category, norm(c.name), norm(c.illustrator), c.hp, attacks(c), damage(c)].join('|')
    : null;
const pokemonKey = (c) =>
  c.category === 'Pokemon' && c.illustrator && c.dexId?.length ? [c.dexId.join('+'), norm(c.illustrator), c.hp, damage(c)].join('|') : null;
const otherKey = (c) =>
  c.category && c.category !== 'Pokemon' && c.illustrator ? [c.set.id, c.category, norm(c.illustrator), c.secret].join('|') : null;
/** Regenbogen-Fassungen: „Hyper rare“ auf Japanisch, auf Englisch meist „Secret Rare“. */
const rainbowKey = (c) =>
  c.category === 'Pokemon' && c.secret && c.dexId?.length && (c.lang === 'ja' ? /^hyper rare$/i : /^(hyper|secret) rare$/i).test(c.rarity ?? '')
    ? [[...c.dexId].sort((a, b) => a - b).join('+'), c.hp, damage(c)].join('|')
    : null;
// Karten mit Besitzer oder Zusatz: Der muss auch auf Englisch stehen.
const OWNERS = [
  [/^キョウ/, /^Koga/], [/^(サカキ|ジョバンニ)/, /^Giovanni/], [/^ナツメ/, /^Sabrina/], [/^エリカ/, /^Erika/], [/^カスミ/, /^Misty/],
  [/^タケシ/, /^Brock/], [/^マチス/, /^Lt\. Surge/], [/^カツラ/, /^Blaine/], [/^ロケット団/, /^Rocket/], [/^わるい|^ダーク|^暗い/, /^Dark/],
  [/^やさしい|^軽い|^ライト/, /^Light/], [/^輝く|^光る|^ひかる/, /^Shining/], [/ex$/i, / ex$/], [/デルタ|δ/, /δ|./],
];
const ownerMatches = (jp, e) => OWNERS.every(([ja, english]) => ja.test(jp.name.trim()) === english.test(e.name) || String(english) === '/δ|./');
const vintageKey = (c) => (c.category === 'Pokemon' && c.dexId?.length ? [c.dexId[0], c.hp, damage(c)].join('|') : null);

const enWithImage = en.filter((c) => c.url);
const reprints = groupBy([...ja, ...en].filter((c) => c.url), reprintKey);
const jaPokemon = groupBy(ja, pokemonKey);
const enPokemon = groupBy(enWithImage, pokemonKey);
const jaOther = groupBy(ja, otherKey);
const enOther = groupBy(enWithImage, otherKey);
const rainbows = groupBy(enWithImage, rainbowKey);
const enBySet = groupBy(enWithImage, (c) => c.set.id);

const votes = new Map();
for (const c of ja) {
  const twins = enPokemon.get(pokemonKey(c));
  if (twins?.length !== 1) continue;
  const v = votes.get(c.set.id) ?? new Map();
  votes.set(c.set.id, v.set(twins[0].set.id, (v.get(twins[0].set.id) ?? 0) + 1));
}
// Sammelsets mit Karten aus vielen Sets, die auf Englisch ein eigenes Gegenstück haben.
const FIXED_PARTNERS = { M6: 'me06', M2a: 'me02.5', M6a: '30th', SV2a: 'sv03.5', SV4a: 'sv04.5', SV8a: 'sv08.5', S12a: 'swsh12.5', SM3p: 'sm3.5' };
const partnerOf = (setId, share) => {
  if (FIXED_PARTNERS[setId]) return FIXED_PARTNERS[setId];
  const list = [...(votes.get(setId) ?? [])].sort((a, b) => b[1] - a[1]);
  const total = list.reduce((sum, [, n]) => sum + n, 0);
  return total >= 8 && list[0][1] / total >= share ? list[0][0] : null;
};
// Regenbogen-Fassung nur, wenn auch die japanische Karte als solche geführt wird.
const rainbow = (c) => /^(sm|swsh)/.test(c.set.id) && /hyper|secret/i.test(c.rarity ?? '');

const RULES = {
  Vintage: (c, sets = VINTAGE_SETS[c.set.id]) => {
    if (c.lang !== 'ja' || !sets || !vintageKey(c)) return [];
    const found = sets.flatMap((s) => enBySet.get(s) ?? []).filter((e) => vintageKey(e) === vintageKey(c) && ownerMatches(c, e));
    const sameArtist = found.filter((e) => c.illustrator && norm(e.illustrator) === norm(c.illustrator));
    return sameArtist.length > 0 ? sameArtist : found;
  },
  Nachdruck: (c) => (reprints.get(reprintKey(c)) ?? []).filter((x) => x.set.id !== c.set.id),
  'JP→EN': (c) => {
    if (c.lang !== 'ja') return [];
    if (pokemonKey(c)) {
      const twins = (enPokemon.get(pokemonKey(c)) ?? []).filter((e) => !rainbow(e) || rainbow({ ...c, set: e.set }));
      const siblings = jaPokemon.get(pokemonKey(c)).filter((x) => x.set.id === c.set.id);
      if (twins.length === 1 && siblings.length === 1) return twins;
      const partner = partnerOf(c.set.id, 0.8);
      const same = twins.filter((e) => e.set.id === partner && e.secret === c.secret);
      if (same.length === 1 && siblings.filter((x) => x.secret === c.secret).length === 1) return same;
      // Mehrere englische Fassungen: nur, wenn sie alle dasselbe Motiv zeigen (Prüfung unten).
      return siblings.length === 1 && !special(c) ? twins.filter((e) => !special(e)) : [];
    }
    const partner = otherKey(c) && partnerOf(c.set.id, 0.9);
    if (!partner || jaOther.get(otherKey(c)).length !== 1) return [];
    const same = enOther.get(otherKey({ ...c, set: { id: partner } })) ?? [];
    return same.length === 1 ? same : [];
  },
  Regenbogen: (c) => {
    if (c.lang !== 'ja' || !rainbowKey(c)) return [];
    const siblings = ja.filter((x) => x.set.id === c.set.id && rainbowKey(x) === rainbowKey(c));
    return siblings.length === 1 ? (rainbows.get(rainbowKey(c)) ?? []) : [];
  },
  // Werte weichen in den Daten manchmal ab: dann zählt, dass es das Pokémon in
  // beiden Sets nur einmal gibt.
  'Vintage-Pokédex': (c, sets = VINTAGE_SETS[c.set.id]) => {
    if (c.lang !== 'ja' || !sets || c.category !== 'Pokemon' || !c.dexId?.length) return [];
    const found = sets.flatMap((s) => enBySet.get(s) ?? []).filter((e) => e.category === 'Pokemon' && e.dexId?.[0] === c.dexId[0] && ownerMatches(c, e));
    const siblings = ja.filter((x) => x.set.id === c.set.id && x.dexId?.[0] === c.dexId[0] && x.category === 'Pokemon');
    return siblings.length === 1 ? found : [];
  },
  'Vintage-Trainer': (c) => {
    const list = c.lang === 'ja' && c.category !== 'Pokemon' && VINTAGE_TRAINERS[c.set.id];
    const name = list && list.names[Number(c.localId) - list.from];
    if (!name || name === '-') return [];
    for (const setId of list.sets) {
      const found = (enBySet.get(setId) ?? []).filter((e) => e.category !== 'Pokemon' && norm(e.name).replace(/^rocketspow/, 'pow') === norm(name));
      if (found.length > 0) return found;
    }
    if (process.env.DEBUG) console.log('nicht gefunden:', c.id, name);
    return [];
  },
  'Kit-Energie': (c) => {
    const main = { dp: 'dp1', hs: 'hgss1', bw: 'bw1', xy: 'xy1', sm: 'sm1' }[/^tk-([a-z]+)-/.exec(c.set.id)?.[1]];
    return main && c.category === 'Energy' ? (enBySet.get(main) ?? []).filter((e) => norm(e.name) === norm(c.name) && !e.secret) : [];
  },
};
const sameMotif = (list) => list.length > 0 && list.every((x) => distance(x, list[0]) <= SAME_MOTIF);

// --- Tabelle -----------------------------------------------------------------

const table = { ja: {}, en: {} };
const base = (url) => url.replace('https://assets.tcgdex.net/', '').replace(/\/(low\.webp|small)$/, '').replace(/\.png$/, '');
const add = (c, url) => ((table[c.lang][c.set.id] ??= {})[c.localId] = base(url));
const count = {};

// Bilder, die der offene Datensatz von pokemontcg.io unter anderer Nummer führt.
const FIXED = {
  'xya-24a': 'xy4/24a', 'xya-28a': 'g1/28a', 'xya-54a': 'xy10/54a', 'xya-55a': 'xy3/55a', 'xya-92a': 'xy6/92a', 'xya-107a': 'xy9/107a',
};
// 20-Jahre-Set: Die vier TURBO-Karten fehlen auf dem TCGdex-Server; „Evolutions“ (xy12) hat dieselben Motive.
table.ja.CP6 = Object.fromEntries([16, 30, 44, 58].map((n) => [`0${n}`, `https://images.pokemontcg.io/xy12/${n < 20 ? n : n + 2}`]));
for (const c of en.filter((x) => !x.url && FIXED[x.id])) add(c, `https://images.pokemontcg.io/${FIXED[c.id]}.png`);
for (const [setId, ptcg] of [['30th-c', 'me55c'], ['30th', 'me55']]) {
  const byName = groupBy(await json(`${PTCG_DATA}/${ptcg}.json`), (c) => norm(c.name));
  const missing = groupBy(en.filter((c) => c.set.id === setId && !c.url), (c) => norm(c.name));
  for (const [name, cards] of missing) {
    // Mew in Rot, Grün und Blau tragen den Buchstaben als Nummer; Palkia heißt dort „Palkia LV.X“.
    const all = byName.get(name) ?? byName.get(`${name}lvx`) ?? [];
    const lettered = all.filter((f) => cards.some((c) => c.localId === f.number));
    const found = lettered.length > 0 ? lettered.sort((a, b) => a.number.localeCompare(b.number)) : all;
    // Gleich viele Karten dieses Namens: der Reihe nach (die Hälften der LEGEND-Karten).
    if (found.length === cards.length) {
      cards.sort((a, b) => a.localId.localeCompare(b.localId, 'en', { numeric: true })).forEach((c, i) => add(c, found[i].images.small));
    } else console.log(`${setId}: ${cards.map((c) => c.localId + ' ' + c.name).join(', ')} nicht eindeutig (${found.map((f) => f.number).join(', ')})`);
  }
}

const open = [...ja, ...en].filter((c) => !c.url && !table[c.lang][c.set.id]?.[c.localId]);
const candidates = new Map(open.map((c) => [c, Object.entries(RULES).map(([name, rule]) => [name, rule(c)])]));
await loadPrints([...candidates.values()].flat().flatMap(([, list]) => (list.length > 1 ? list : [])));
for (const [c, rules] of candidates) {
  const hit = rules.find(([, list]) => sameMotif(list));
  if (!hit) continue;
  // Unter gleichen Motiven die TCGdex-Fassung, die ist kleiner.
  add(c, (hit[1].find((x) => x.url.includes('tcgdex')) ?? hit[1][0]).url);
  count[hit[0]] = (count[hit[0]] ?? 0) + 1;
}

const byName = ([a], [b]) => a.localeCompare(b, 'en', { numeric: true });
const lines = (sets) =>
  Object.entries(sets).sort(byName).map(([set, cards]) => `${JSON.stringify(set)}:${JSON.stringify(Object.fromEntries(Object.entries(cards).sort(byName)))}`);
fs.writeFileSync(OUT, `{\n"ja":{\n${lines(table.ja).join(',\n')}\n},\n"en":{\n${lines(table.en).join(',\n')}\n}\n}\n`);
console.log('zugeordnet:', count);
for (const lang of ['ja', 'en']) {
  const left = open.filter((c) => c.lang === lang && !table[lang][c.set.id]?.[c.localId]);
  const bySet = Object.entries(Object.groupBy(left, (c) => c.set.id)).sort((a, b) => b[1].length - a[1].length);
  console.log(`${lang}: weiter ohne Bild ${left.length} – ${bySet.map(([s, l]) => `${s} ${l.length}`).join(', ')}`);
}

// --- Prüfung an Karten mit bekanntem Bild ------------------------------------

const probe = { ...RULES };
delete probe['Vintage-Trainer'];
delete probe['Kit-Energie'];
// Vintage hat keine eigenen Bilder: dieselbe Regel an neueren Sets messen.
probe.Vintage = (c) => {
  const partner = !c.secret && !special(c) && partnerOf(c.set.id, 0.5);
  return partner ? RULES.Vintage({ ...c, illustrator: null }, [partner]).filter((e) => !special(e)) : [];
};
probe['Vintage-Pokédex'] = (c) => {
  const partner = !c.secret && !special(c) && partnerOf(c.set.id, 0.5);
  return partner ? RULES['Vintage-Pokédex'](c, [partner]).filter((e) => !special(e)) : [];
};
for (const [name, rule] of Object.entries(probe)) {
  const cases = [...ja, ...en].filter((c) => c.url && (c.lang === 'en' ? name === 'Nachdruck' : c.url.includes('/ja/'))).map((c) => [c, rule(c)]).filter(([, l]) => l.length > 0);
  const sample = cases.filter((_, i) => i % Math.ceil(cases.length / 700) === 0);
  await loadPrints(sample.flatMap(([c, l]) => [c, ...l]));
  for (const lang of ['ja', 'en']) {
    const used = sample.filter(([c, l]) => c.lang === lang && sameMotif(l));
    const wrong = used.filter(([c, l]) => distance(c, l[0]) > 0.2);
    if (used.length > 0) console.log(`Prüfung ${name} (${lang}): ${used.length - wrong.length} von ${used.length} zeigen dasselbe Motiv. Abweichend: ${wrong.slice(0, 12).map(([c, l]) => `${c.id}→${l[0].id}`).join(', ')}`);
  }
}
await browser.close();
await vite.close();
