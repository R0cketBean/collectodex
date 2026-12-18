// Sichten-Stapel aus einer CSV zurücklesen (Gegenstück zu `sortStackCsv`).
// Liest auch Dateien aus v1.3.2 (ohne Karten-ID, „Stückpreis ab (EUR)“) und
// solche, die Excel neu gespeichert hat: Windows-Kodierung, verlorene
// führende Nullen („088“ → „88“), anderes Trennzeichen.
// Reine Funktionen ohne React und Browser, damit sie testbar bleiben.

import type { CatalogLang, CatalogVariant } from '../types/models';
import { isCardCondition, type CardCondition } from './cardCondition';
import { addToStack, setOwnPrice, setPhoto, stackKey, type NewStackEntry, type StackEntry } from './scanStack';
import { parseThreshold, SORT_PRICE_LABEL } from './sortStack';

export interface SortCsvRow {
  /** Zeile in der Datei, für Meldungen (Kopfzeile = 1). */
  line: number;
  name: string;
  setName: string;
  localId: string;
  lang: CatalogLang;
  variant: CatalogVariant;
  condition?: CardCondition;
  quantity: number;
  cardId?: string;
  ownPrice?: number;
}

/** Zeile, die sich nicht übernehmen lässt, mit Grund. */
export interface SortCsvProblem {
  line: number;
  text: string;
  quantity: number;
  reason: string;
}

export interface SortCsv {
  rows: SortCsvRow[];
  problems: SortCsvProblem[];
}

/** UTF-8, sonst Windows-1252 (so speichert Excel „CSV“ ohne UTF-8). */
export const decodeCsv = (bytes: ArrayBuffer | Uint8Array): string => {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
};

/** CSV in Zeilen und Zellen zerlegen; Anführungszeichen dürfen Trenner und Umbrüche enthalten. */
const splitCsv = (text: string, delimiter: string): Array<{ line: number; cells: string[] }> => {
  const rows: Array<{ line: number; cells: string[] }> = [];
  let cells: string[] = [];
  let cell = '';
  let quoted = false;
  let line = 1;
  let start = 1;
  const endRow = () => {
    cells.push(cell);
    if (cells.some((c) => c.trim() !== '')) rows.push({ line: start, cells: cells.map((c) => c.trim()) });
    cells = [];
    cell = '';
  };
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '\n') line += 1;
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === '') quoted = true;
    else if (ch === delimiter) {
      cells.push(cell);
      cell = '';
    } else if (ch === '\n') {
      endRow();
      start = line;
    } else if (ch !== '\r') cell += ch;
  }
  endRow();
  return rows;
};

/** Name aus `=HYPERLINK("url";"Name")` (unser Export); sonst unverändert. */
const unlinkName = (cell: string): string => {
  const m = /^=HYPERLINK\(\s*"(?:[^"]|"")*"\s*[;,]\s*"((?:[^"]|"")*)"\s*\)$/i.exec(cell);
  return m ? m[1].replace(/""/g, '"') : cell;
};

const LANGS: Record<string, CatalogLang> = { de: 'de', en: 'en', jp: 'ja', ja: 'ja' };
const REQUIRED = ['name', 'set', 'nummer', 'sprache', 'anzahl'];

/** Liest die Liste; `null`, wenn es keine Sichten-Liste ist. */
export const parseSortCsv = (raw: string): SortCsv | null => {
  const text = raw.replace(/^\uFEFF/, '');
  const head = text.slice(0, text.search(/[\r\n]|$/));
  const delimiter = [';', '\t', ','].find((d) => head.split(d).length >= REQUIRED.length);
  if (!delimiter) return null;
  const [header, ...body] = splitCsv(text, delimiter);
  const columns = header.cells.map((c) => c.toLowerCase());
  if (REQUIRED.some((c) => !columns.includes(c))) return null;

  const result: SortCsv = { rows: [], problems: [] };
  for (const { line, cells } of body) {
    const get = (column: string) => cells[columns.indexOf(column)] ?? '';
    const [name, setName, localId] = [unlinkName(get('name')), get('set'), get('nummer')];
    const quantity = /^\d+$/.test(get('anzahl')) ? Number(get('anzahl')) : 0;
    const lang = LANGS[get('sprache').toLowerCase()];
    const reason = !setName || !localId
      ? 'Set oder Nummer fehlt'
      : !lang
        ? 'Sprache unbekannt'
        : quantity < 1
          ? 'Anzahl nicht lesbar'
          : null;
    if (reason) {
      result.problems.push({ line, text: [name, setName, localId].filter(Boolean).join(' · '), quantity, reason });
      continue;
    }
    const condition = get('zustand').toLowerCase();
    // Seit v1.7.2 eigene Spalte; ältere Dateien kennen nur die Preisart.
    const own = get('eigener preis (eur)')
      ? parseThreshold(get('eigener preis (eur)'))
      : get('preisart') === SORT_PRICE_LABEL.own
        ? parseThreshold(get('stückpreis (eur)'))
        : null;
    result.rows.push({
      line,
      name,
      setName,
      localId,
      lang,
      variant: get('reverse holo').toLowerCase() === 'ja' ? 'reverse' : 'normal',
      ...(isCardCondition(condition) ? { condition } : {}),
      quantity,
      ...(get('karten-id') ? { cardId: get('karten-id') } : {}),
      ...(own !== null ? { ownPrice: own } : {}),
    });
  }
  return result;
};

/** Zugeordnete Karte aus der Datei. */
export type ImportedEntry = NewStackEntry & { quantity: number };

/**
 * Importierte Karten übernehmen. „add“ zählt sie zum Stapel dazu; ein dort
 * schon eingetragener eigener Preis bleibt. „replace“ ersetzt den Stapel,
 * behält aber Preise und Scan-Fotos der Karten, die schon darin lagen.
 */
export const importIntoStack = (
  stack: StackEntry[],
  entries: ImportedEntry[],
  mode: 'add' | 'replace'
): StackEntry[] => {
  // Von hinten, damit die Reihenfolge der Datei erhalten bleibt (Neueste stehen vorn).
  const start: StackEntry[] = mode === 'add' ? stack : [];
  return entries.reduceRight<StackEntry[]>((s, entry) => {
    const key = stackKey(entry);
    const known = stack.find((e) => e.cardId === entry.cardId && e.lang === entry.lang);
    const had = s.find((e) => e.key === key);
    const { ownPrice, ...card } = entry;
    let next = addToStack(s, { ...card, price: known?.price ?? undefined, hasReverse: known?.hasReverse });
    if (ownPrice !== undefined && had?.ownPrice === undefined) next = setOwnPrice(next, key, ownPrice);
    return known?.photo ? setPhoto(next, entry.cardId, entry.lang, known.photo) : next;
  }, start);
};
