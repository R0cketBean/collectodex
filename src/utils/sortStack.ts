// Kartenscanner, Sichten-Modus: Doppelte oder Bulk durchscannen und sehen,
// welche Karten sich lohnen. Der Sichten-Stapel ändert die Sammlung nicht;
// er nutzt dieselben Einträge und Preise wie der Stapel (scanStack), trennt
// aber an einer einstellbaren Grenze in „lohnt sich“ und „Bulk“.
// Reine Funktionen ohne React und Browser, damit sie testbar bleiben.

import { unitPrice, type StackEntry } from './scanStack';

/** Vorgabe: ab 1,00 € („ab“-Preis) lohnt sich eine Karte. */
export const DEFAULT_SORT_THRESHOLD = 1;

export type SortVerdict = 'valuable' | 'bulk' | 'unpriced' | 'loading';

/** Einstufung einer Karte; die Grenze selbst zählt schon als „lohnt sich“. */
export const sortVerdict = (e: Pick<StackEntry, 'price' | 'variant'>, threshold: number): SortVerdict => {
  if (e.price === undefined) return 'loading';
  const price = unitPrice(e);
  if (price === null) return 'unpriced';
  return price >= threshold ? 'valuable' : 'bulk';
};

/** Teuerste zuerst; Karten ohne Preis (oder noch ladend) ans Ende, dort in Scan-Reihenfolge. */
export const sortByValue = (stack: StackEntry[]): StackEntry[] =>
  stack
    .map((e, index) => ({ e, index, price: unitPrice(e) }))
    .sort((a, b) => {
      if (a.price === null && b.price === null) return a.index - b.index;
      if (a.price === null) return 1;
      if (b.price === null) return -1;
      return b.price - a.price || a.index - b.index;
    })
    .map(({ e }) => e);

export interface SortGroup {
  cards: number;
  value: number;
}

export interface SortTotals {
  valuable: SortGroup;
  bulk: SortGroup;
  /** Karten ohne bekannten Preis oder noch ladend. */
  unpriced: number;
}

const round = (v: number) => Math.round(v * 100) / 100;

export const sortTotals = (stack: StackEntry[], threshold: number): SortTotals =>
  stack.reduce<SortTotals>(
    (t, e) => {
      const verdict = sortVerdict(e, threshold);
      if (verdict !== 'valuable' && verdict !== 'bulk') return { ...t, unpriced: t.unpriced + e.quantity };
      const group = t[verdict];
      const value = (unitPrice(e) ?? 0) * e.quantity;
      return { ...t, [verdict]: { cards: group.cards + e.quantity, value: round(group.value + value) } };
    },
    { valuable: { cards: 0, value: 0 }, bulk: { cards: 0, value: 0 }, unpriced: 0 }
  );

/** Eingabe der Grenze („0,5“, „1,00 €“, „2“) → Zahl ≥ 0; Unlesbares → null. */
export const parseThreshold = (raw: string): number | null => {
  const cleaned = raw.replace(/€/g, '').replace(/\s/g, '').replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(cleaned)) return null;
  return round(Number(cleaned));
};

const LANG_LABEL = { de: 'DE', en: 'EN', ja: 'JP' } as const;
const VERDICT_LABEL: Record<SortVerdict, string> = {
  valuable: 'lohnt sich',
  bulk: 'Bulk',
  unpriced: 'ohne Preis',
  loading: 'ohne Preis',
};

// Für Excel in Deutschland: Semikolon als Trenner, Komma als Dezimalzeichen.
const csvCell = (v: string) => (/[;"\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
const csvNumber = (v: number | null) => (v === null ? '' : v.toFixed(2).replace('.', ','));

/**
 * Sichten-Stapel als CSV, nach Wert sortiert. Mit BOM, damit Excel Umlaute
 * richtig liest. Preise: günstigstes Cardmarket-Angebot („ab“).
 */
export const sortStackCsv = (stack: StackEntry[], threshold: number): string => {
  const header = ['Name', 'Set', 'Nummer', 'Sprache', 'Reverse Holo', 'Anzahl', 'Stückpreis ab (EUR)', 'Summe (EUR)', 'Einstufung'];
  const rows = sortByValue(stack).map((e) => {
    const price = unitPrice(e);
    return [
      csvCell(e.name),
      csvCell(e.setName),
      csvCell(e.localId),
      LANG_LABEL[e.lang],
      e.variant === 'reverse' ? 'ja' : 'nein',
      String(e.quantity),
      csvNumber(price),
      csvNumber(price === null ? null : round(price * e.quantity)),
      VERDICT_LABEL[sortVerdict(e, threshold)],
    ].join(';');
  });
  return `\uFEFF${[header.join(';'), ...rows].join('\r\n')}\r\n`;
};
