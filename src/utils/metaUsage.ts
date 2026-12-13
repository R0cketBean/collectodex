// Meta-Hinweis beim Sichten: Welche Karten stecken gerade in Turnierdecks?
// Wertet Decklisten aus (services/limitless.ts) und ordnet sie Karten im Stapel
// zu. Reine Funktionen ohne React und Browser, damit sie testbar bleiben.
//
// Trainer- und Spezial-Energiekarten zählen über den englischen Namen, denn
// jeder Nachdruck darf gespielt werden. Bei Pokémon gibt es unter einem Namen
// viele verschiedene Karten, dort zählt nur genau dieser Druck (Set und Nummer).
// Japanische Karten bleiben außen vor: Die Zuordnung zu den englischen fehlt.

/** Ab diesem Anteil der Decks bekommt eine Karte den Hinweis. */
export const META_MIN_SHARE = 0.02;

export interface DeckCard {
  name: string;
  set?: string;
  number?: string;
  count: number;
}

/** Deckliste nach Art: `pokemon`, `trainer`, `energy`. */
export type Decklist = Record<string, DeckCard[]>;

export interface MetaUse {
  /** Anteil der Decks mit dieser Karte, 0 … 1. */
  share: number;
  /** Durchschnittliche Anzahl in den Decks, die sie spielen. */
  copies: number;
}

export interface MetaData {
  /** Zeitpunkt des Abrufs (ms). */
  at: number;
  decks: number;
  tournaments: number;
  /** Nur Karten ab META_MIN_SHARE; Schlüssel aus `printKey` bzw. `nameKey`. */
  uses: Record<string, MetaUse>;
}

/** „001“ → „1“, „TG05“ → „TG5“. */
const plainNumber = (number: string) => number.trim().toUpperCase().replace(/^([A-Z]*)0+(?=\d)/, '$1');

const printKey = (setCode: string, number: string) => `p:${setCode.toUpperCase()}-${plainNumber(number)}`;

const nameKey = (name: string) =>
  `n:${name
    .replace(/\(.*?\)/g, '')
    .normalize('NFKD')
    .replace(/[̀-ͯ'’]/g, '')
    .trim()
    .toLowerCase()}`;

// Basis-Energien spielt jeder, sie sind trotzdem nichts wert.
const BASIC_ENERGY = /^(basic )?(grass|fire|water|lightning|psychic|fighting|darkness|metal|fairy|dragon) energy$/i;

const isCard = (c: unknown): c is DeckCard =>
  typeof c === 'object' && c !== null && typeof (c as DeckCard).name === 'string';

/** Zählt, in wie vielen Decks jede Karte steckt (je Deck einmal) und wie oft. */
export const summarizeDecks = (lists: Decklist[], tournaments: number, at: number): MetaData => {
  const total = new Map<string, { decks: number; copies: number }>();
  let decks = 0;
  for (const list of lists) {
    const inDeck = new Map<string, number>();
    for (const [kind, cards] of Object.entries(list)) {
      if (!Array.isArray(cards)) continue;
      for (const c of cards) {
        if (!isCard(c) || BASIC_ENERGY.test(c.name)) continue;
        const key = kind !== 'pokemon' ? nameKey(c.name) : c.set && c.number ? printKey(c.set, String(c.number)) : null;
        const count = Number(c.count);
        if (key && count > 0) inDeck.set(key, (inDeck.get(key) ?? 0) + count);
      }
    }
    if (inDeck.size === 0) continue;
    decks++;
    for (const [key, count] of inDeck) {
      const t = total.get(key) ?? { decks: 0, copies: 0 };
      total.set(key, { decks: t.decks + 1, copies: t.copies + count });
    }
  }
  const uses: Record<string, MetaUse> = {};
  for (const [key, t] of total) {
    const share = t.decks / decks;
    if (share >= META_MIN_SHARE) uses[key] = { share, copies: t.copies / t.decks };
  }
  return { at, decks, tournaments, uses };
};

/** Englische Fassung eines Sets: offizielles Kürzel („PAR“) und Kartennamen je Nummer. */
export interface EnglishSet {
  code?: string;
  names: Record<string, string>;
}

/** Hinweis für eine Karte; `null`, wenn sie kaum oder gar nicht gespielt wird. */
export const metaUseOf = (meta: MetaData, set: EnglishSet | undefined, localId: string): MetaUse | null => {
  if (!set) return null;
  const name = set.names[localId];
  return (set.code ? meta.uses[printKey(set.code, localId)] : undefined) ?? (name ? meta.uses[nameKey(name)] : undefined) ?? null;
};

/** Gespeicherten Stand prüfen. */
export const parseMeta = (raw: unknown): MetaData | null => {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Partial<MetaData>;
  const ok =
    typeof r.at === 'number' &&
    typeof r.decks === 'number' &&
    r.decks > 0 &&
    typeof r.tournaments === 'number' &&
    typeof r.uses === 'object' &&
    r.uses !== null;
  return ok ? (r as MetaData) : null;
};

/** „12 %“; kleine Anteile mit einer Nachkommastelle. */
export const formatShare = (share: number): string => {
  const percent = share * 100;
  return `${percent.toLocaleString('de-DE', { maximumFractionDigits: percent < 10 ? 1 : 0 })} %`;
};
