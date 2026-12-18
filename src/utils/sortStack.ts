// Kartenscanner, Sichten-Modus: Doppelte oder Bulk durchscannen und sehen,
// welche Karten sich lohnen. Der Sichten-Stapel ändert die Sammlung nicht;
// er nutzt dieselben Einträge und Preise wie der Stapel (scanStack), trennt
// aber an einer einstellbaren Grenze in „lohnt sich“ und „Bulk“.
// Anders als beim Sammeln zählt hier in der Vorgabe nicht das billigste Angebot („ab“, oft
// 2 Cent für ein beschädigtes fremdsprachiges Exemplar), sondern was zuletzt
// bezahlt wurde: der 30-Tage-Schnitt – oder ein selbst eingetragener Preis. Weil der Schnitt
// bei neuen Sets den Angeboten hinterherhinkt, lässt sich in den Einstellungen
// auf „ab“ umstellen (`SortPriceBasis`).
// Reine Funktionen ohne React und Browser, damit sie testbar bleiben.

import type { CatalogVariant } from '../types/models';
import { conditionOf } from './cardCondition';
import { buildCardmarketFilter, DEFAULT_CATALOG_SETTINGS, type CatalogSettings, type SortPriceBasis } from './catalogSettings';
import { cardmarketProductUrl } from '../services/tcgdex';
import { unitPrice, type StackEntry, type StackPrice } from './scanStack';

/** Vorgabe: ab 1,00 € lohnt sich eine Karte. */
export const DEFAULT_SORT_THRESHOLD = 1;

/** Woher der Preis stammt. */
export type SortPriceSource = 'own' | 'avg30' | 'trend' | 'low';

export interface SortPrice {
  value: number;
  source: SortPriceSource;
}

type Priced = Pick<StackEntry, 'price' | 'variant' | 'ownPrice'>;

/** Realistischer Marktpreis: Schnitt der letzten 30 Tage, sonst Trend, sonst günstigstes Angebot. */
export const marketPrice = (price: StackPrice | null | undefined, variant: CatalogVariant): SortPrice | null => {
  if (!price) return null;
  // Ohne Reverse-Preis gilt der normale, wie im Sammel-Stapel (unitPrice).
  const reverse = variant === 'reverse' && price.reverseTrend !== null;
  const values: Array<[SortPriceSource, number | null | undefined]> = reverse
    ? [['avg30', price.reverseAvg30], ['trend', price.reverseTrend]]
    : [['avg30', price.avg30], ['trend', price.trend], ['low', price.low]];
  for (const [source, value] of values) if (value != null) return { value, source };
  return null;
};

/** Günstigstes Angebot („ab“); ohne Angebot der Trend. */
const offerPrice = (price: StackPrice | null | undefined, variant: CatalogVariant): SortPrice | null => {
  const value = unitPrice({ price, variant });
  if (!price || value === null) return null;
  const reverse = variant === 'reverse' && price.reverseTrend !== null;
  return { value, source: (reverse ? price.reverseLow : price.low) !== null ? 'low' : 'trend' };
};

/** Cardmarket-Preis nach gewählter Basis. */
export const basisPrice = (
  price: StackPrice | null | undefined,
  variant: CatalogVariant,
  basis: SortPriceBasis
): SortPrice | null => (basis === 'low' ? offerPrice : marketPrice)(price, variant);

/** Der jeweils andere Wert, als Vergleich klein daneben. */
export const otherBasis = (basis: SortPriceBasis): SortPriceBasis => (basis === 'low' ? 'avg30' : 'low');

/** Stückpreis beim Sichten; ein eigener Preis hat Vorrang. */
export const sortPrice = (e: Priced, basis: SortPriceBasis = 'avg30'): SortPrice | null =>
  e.ownPrice !== undefined ? { value: e.ownPrice, source: 'own' } : basisPrice(e.price, e.variant, basis);

const sortValue = (e: Priced, basis: SortPriceBasis): number | null => sortPrice(e, basis)?.value ?? null;

// Ab hier lohnt ein Blick auf Cardmarket: mindestens 50 Cent und das Fünffache von „ab“.
const GAP_MIN = 0.5;
const GAP_FACTOR = 5;

/** Günstigstes Angebot und Marktpreis liegen weit auseinander – besser selbst nachsehen. */
export const isPriceUnsure = (e: Priced): boolean => {
  if (e.ownPrice !== undefined) return false;
  const price = marketPrice(e.price, e.variant);
  if (!price) return false;
  const low = unitPrice(e);
  return low !== null && price.value >= GAP_MIN && price.value >= low * GAP_FACTOR;
};

/** Die Preisquelle verwechselt die Karte mit einem anderen Produkt, daher gibt es keinen Preis. */
export const isPriceUnclear = (e: Priced): boolean => e.ownPrice === undefined && e.price?.unclear === true;

export type SortVerdict = 'valuable' | 'bulk' | 'unpriced' | 'loading';

/** Einstufung einer Karte; die Grenze selbst zählt schon als „lohnt sich“. */
export const sortVerdict = (e: Priced, threshold: number, basis: SortPriceBasis = 'avg30'): SortVerdict => {
  if (e.price === undefined && e.ownPrice === undefined) return 'loading';
  const price = sortValue(e, basis);
  if (price === null) return 'unpriced';
  return price >= threshold ? 'valuable' : 'bulk';
};

/** Teuerste zuerst; Karten ohne Preis (oder noch ladend) ans Ende, dort in Scan-Reihenfolge. */
export const sortByValue = (stack: StackEntry[], basis: SortPriceBasis = 'avg30'): StackEntry[] =>
  stack
    .map((e, index) => ({ e, index, price: sortValue(e, basis) }))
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

export const sortTotals = (stack: StackEntry[], threshold: number, basis: SortPriceBasis = 'avg30'): SortTotals =>
  stack.reduce<SortTotals>(
    (t, e) => {
      const verdict = sortVerdict(e, threshold, basis);
      if (verdict !== 'valuable' && verdict !== 'bulk') return { ...t, unpriced: t.unpriced + e.quantity };
      const group = t[verdict];
      const value = (sortValue(e, basis) ?? 0) * e.quantity;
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

export const SORT_PRICE_LABEL: Record<SortPriceSource, string> = {
  own: 'eigener Preis',
  avg30: 'Ø 30 Tage',
  trend: 'Trend',
  low: 'ab',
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
const csvNumber = (v: number | null | undefined) => (v == null ? '' : v.toFixed(2).replace('.', ','));
const formulaText = (v: string) => `"${v.replace(/"/g, '""')}"`;

/**
 * Name als Formel `=HYPERLINK("url";"Name")`: In Excel ist der Name dann ein
 * Link zu Cardmarket. Deutsches Excel erwartet das Semikolon als Trenner der
 * Argumente; die Zelle steht deshalb in Anführungszeichen. Der Import liest
 * den Namen wieder heraus (utils/sortStackImport).
 */
const nameLink = (name: string, url: string) => `=HYPERLINK(${formulaText(url)};${formulaText(name)})`;

/** Cardmarket-Werte der Fassung; Reverse wie im Stapel nur, wenn es Reverse-Preise gibt. */
const variantPrices = (e: StackEntry) => {
  const p = e.price;
  if (!p) return { trend: null, avg30: null };
  return e.variant === 'reverse' && p.reverseTrend !== null
    ? { trend: p.reverseTrend, avg30: p.reverseAvg30 ?? null }
    : { trend: p.trend, avg30: p.avg30 };
};

const hint = (e: StackEntry) => (isPriceUnclear(e) ? 'Preis unklar' : isPriceUnsure(e) ? 'Preis unsicher' : '');

type LinkSettings = Pick<CatalogSettings, 'sellerCountry' | 'language' | 'minCondition'>;

/** Derselbe Link wie der Cardmarket-Knopf der Stapelzeile. */
export const stackCardmarketUrl = (e: StackEntry, settings: LinkSettings = DEFAULT_CATALOG_SETTINGS): string =>
  cardmarketProductUrl(e.price?.idProduct, e.name, buildCardmarketFilter(settings, e.lang, true, e.variant, e.condition));

export const SORT_CSV_HEADER = [
  'Name', 'Cardmarket-Link', 'Set', 'Set-Kürzel', 'Nummer', 'Sprache', 'Reverse Holo', 'Zustand', 'Anzahl',
  'Stückpreis (EUR)', 'Summe (EUR)', 'Einstufung', 'Preisart', 'Eigener Preis (EUR)',
  'ab (EUR)', 'Trend (EUR)', 'Ø 30 Tage (EUR)', 'Hinweis', 'Cardmarket-ID', 'Karten-ID',
];

/**
 * Sichten-Stapel als CSV, nach Wert sortiert, zum Weiterarbeiten in Excel.
 * Mit BOM, damit Excel Umlaute richtig liest. „Preisart“ sagt, woher der
 * Stückpreis stammt; „ab“, Trend und Ø 30 Tage stehen unabhängig von der
 * Einstellung daneben, ohne Ersatzwerte. Der Name ist ein Link zu Cardmarket,
 * die Spalte „Cardmarket-Link“ hat die Adresse noch einmal als Text (für
 * Numbers und zum Kopieren). Die Karten-ID braucht der Import.
 */
export const sortStackCsv = (
  stack: StackEntry[],
  threshold: number,
  basis: SortPriceBasis = 'avg30',
  settings: LinkSettings = DEFAULT_CATALOG_SETTINGS
): string => {
  const rows = sortByValue(stack, basis).map((e) => {
    const source = sortPrice(e, basis)?.source;
    const price = sortValue(e, basis);
    const url = stackCardmarketUrl(e, settings);
    const { trend, avg30 } = variantPrices(e);
    return [
      csvCell(nameLink(e.name, url)),
      csvCell(url),
      csvCell(e.setName),
      csvCell(e.setId),
      csvCell(e.localId),
      LANG_LABEL[e.lang],
      e.variant === 'reverse' ? 'ja' : 'nein',
      e.condition ? conditionOf(e.condition).short : '',
      String(e.quantity),
      csvNumber(price),
      csvNumber(price === null ? null : round(price * e.quantity)),
      VERDICT_LABEL[sortVerdict(e, threshold, basis)],
      source ? SORT_PRICE_LABEL[source] : '',
      csvNumber(e.ownPrice),
      csvNumber(unitPrice(e)),
      csvNumber(trend),
      csvNumber(avg30),
      hint(e),
      e.price?.idProduct != null ? String(e.price.idProduct) : '',
      csvCell(e.cardId),
    ].join(';');
  });
  return `\uFEFF${[SORT_CSV_HEADER.join(';'), ...rows].join('\r\n')}\r\n`;
};
