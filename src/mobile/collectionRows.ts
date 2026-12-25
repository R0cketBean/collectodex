import type { Category, CollectionItem } from '../types/models';
import { getPrimaryImage } from '../utils/itemImages';

// Zeilen der Sammlungsansicht am iPhone: alle Kategorien in einer Liste,
// gefiltert nach Kategorie oder Doppelten, durchsucht und sortiert.

export interface CollectionRow {
  item: CollectionItem;
  category: Category;
  name: string;
  /** Erweiterung, sonst Produktart, sonst Kategorie. */
  group: string;
  quantity: number;
  value: number;
  profit: number;
  /** ISO-Datum „Gekauft am“, sonst Anlagedatum. */
  date: string;
  image: string | null;
}

export type CollectionSort = 'wert' | 'name' | 'set' | 'datum';
export const COLLECTION_SORTS: { id: CollectionSort; label: string }[] = [
  { id: 'wert', label: 'Wert' },
  { id: 'name', label: 'Name' },
  { id: 'set', label: 'Set' },
  { id: 'datum', label: 'Datum' },
];
export const isCollectionSort = (v: unknown): v is CollectionSort => COLLECTION_SORTS.some((s) => s.id === v);

/** Ansichten neben den Kategorien selbst. */
export const VIEW_ALL = 'alle';
export const VIEW_DUPLICATES = 'doppelte';

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const dayOf = (v: unknown): string => {
  if (typeof v === 'string' && v) return v.slice(0, 10);
  const d = v instanceof Date ? v : null;
  return d && !Number.isNaN(d.getTime()) ? d.toISOString().slice(0, 10) : '';
};

export const buildRows = (
  items: CollectionItem[],
  categories: Category[],
  calculateItemValue: (item: CollectionItem) => Record<string, unknown>
): CollectionRow[] => {
  const byId = new Map(categories.map((c) => [c.id, c]));
  return items.flatMap((item) => {
    const category = byId.get(item.categoryId);
    if (!category) return [];
    const calc = calculateItemValue(item);
    const value = num(calc.totalValue);
    return [
      {
        item,
        category,
        name: text(item.values?.name) || 'Unbenannt',
        group: text(item.values?.expansion) || text(item.values?.category) || category.name,
        quantity: num(item.values?.quantity),
        value,
        profit: value - num(calc.totalCost),
        date: dayOf(item.values?.addedDate) || dayOf(item.createdAt),
        image: getPrimaryImage(item.images),
      },
    ];
  });
};

const isCardCategory = (c: Category) => c.attributes?.some((a) => a.id === 'expansion') ?? false;

/**
 * Dieselbe Karte: gleiche Katalogkarte, Fassung und Sprache; ohne Verknüpfung gleicher
 * Name, Set und Sprache. Je Kategorie: Eine gegradete Karte ist kein Doppel der losen.
 */
const cardKey = ({ item, name, group }: CollectionRow): string => {
  const ref = item.catalog;
  return `${item.categoryId}|` + (ref
    ? `k|${ref.lang ?? 'de'}|${ref.cardId}|${ref.variant ?? 'normal'}`
    : `n|${name}|${group}|${text(item.values?.language)}`.toLowerCase());
};

/** Karten, von denen mehr als ein Exemplar da ist – in einem Eintrag oder über mehrere verteilt. */
export const duplicateRows = (rows: CollectionRow[]): CollectionRow[] => {
  const cards = rows.filter((r) => r.item.catalog || isCardCategory(r.category));
  const counts = new Map<string, number>();
  for (const r of cards) counts.set(cardKey(r), (counts.get(cardKey(r)) ?? 0) + r.quantity);
  return cards.filter((r) => (counts.get(cardKey(r)) ?? 0) > 1);
};

export const rowsOfView = (rows: CollectionRow[], view: string): CollectionRow[] =>
  view === VIEW_ALL ? rows : view === VIEW_DUPLICATES ? duplicateRows(rows) : rows.filter((r) => r.category.id === view);

/** Jedes Suchwort muss in einem Textfeld vorkommen (Name, Set, Sprache, Zustand …). */
export const searchRows = (rows: CollectionRow[], query: string): CollectionRow[] => {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return rows;
  return rows.filter((r) => {
    const haystack = [r.name, r.group, r.category.name, ...Object.values(r.item.values ?? {}).filter((v) => typeof v === 'string')]
      .join(' ')
      .toLowerCase();
    return words.every((w) => haystack.includes(w));
  });
};

const byName = (a: CollectionRow, b: CollectionRow) => a.name.localeCompare(b.name, 'de', { numeric: true });

export const sortRows = (rows: CollectionRow[], sort: CollectionSort): CollectionRow[] =>
  [...rows].sort((a, b) => {
    if (sort === 'wert') return b.value - a.value || byName(a, b);
    if (sort === 'datum') return b.date.localeCompare(a.date) || byName(a, b);
    if (sort === 'set') return a.group.localeCompare(b.group, 'de', { numeric: true }) || byName(a, b);
    return byName(a, b);
  });

/** Nach Set sortierte Zeilen in Abschnitte teilen. */
export const groupRows = (rows: CollectionRow[]): { group: string; rows: CollectionRow[]; value: number }[] => {
  const groups: { group: string; rows: CollectionRow[]; value: number }[] = [];
  for (const row of rows) {
    const last = groups[groups.length - 1];
    if (last?.group === row.group) {
      last.rows.push(row);
      last.value += row.value;
    } else groups.push({ group: row.group, rows: [row], value: row.value });
  }
  return groups;
};
