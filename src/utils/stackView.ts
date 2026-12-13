// Ansicht der Stapel des Kartenscanners: filtern und sortieren. Ändert nur,
// was die Liste zeigt – Stapel, Summen und Export bleiben, wie sie sind.
// Reine Funktionen ohne React und Browser, damit sie testbar bleiben.

import type { CatalogLang, CatalogVariant } from '../types/models';
import type { StackEntry } from './scanStack';
import { searchStack } from './stackSearch';

export type StackSortKey = 'scanned' | 'price' | 'set' | 'name' | 'language' | 'quantity' | 'meta';
export type SortDirection = 'asc' | 'desc';

export interface StackSort {
  key: StackSortKey;
  direction: SortDirection;
}

export interface StackFilter {
  query: string;
  lang: CatalogLang | 'all';
  variant: CatalogVariant | 'all';
  /** `stackSetKey` des Sets oder „all“. */
  set: string;
  /** Nur Karten, die in Turnierdecks gespielt werden. */
  meta: boolean;
}

/** Anteil an den Turnierdecks; `null` ohne Meta-Hinweis. */
export type ShareOf = (e: StackEntry) => number | null;
const noShare: ShareOf = () => null;

export const NO_FILTER: StackFilter = { query: '', lang: 'all', variant: 'all', set: 'all', meta: false };

/** Richtung, mit der eine Sortierung sinnvoll beginnt: Preis und Anzahl hoch, Text von A an. */
export const DEFAULT_DIRECTION: Record<StackSortKey, SortDirection> = {
  scanned: 'desc',
  price: 'desc',
  quantity: 'desc',
  meta: 'desc',
  set: 'asc',
  name: 'asc',
  language: 'asc',
};

/** Deutsche und englische Ausgabe eines Sets haben dieselbe Kennung, also zählt die Sprache mit. */
export const stackSetKey = (e: Pick<StackEntry, 'lang' | 'setId'>) => `${e.lang}:${e.setId}`;

const LANGS: CatalogLang[] = ['de', 'en', 'ja'];
const text = new Intl.Collator('de', { numeric: true, sensitivity: 'base' });

export interface StackOptions {
  langs: CatalogLang[];
  sets: Array<{ key: string; name: string; lang: CatalogLang }>;
  variants: CatalogVariant[];
}

/** Auswahlmöglichkeiten, die im Stapel wirklich vorkommen; Sets passend zur gewählten Sprache. */
export const stackOptions = (stack: StackEntry[], lang: StackFilter['lang'] = 'all'): StackOptions => {
  const sets = new Map(
    stack
      .filter((e) => lang === 'all' || e.lang === lang)
      .map((e) => [stackSetKey(e), { key: stackSetKey(e), name: e.setName || e.setId, lang: e.lang }])
  );
  return {
    langs: LANGS.filter((l) => stack.some((e) => e.lang === l)),
    sets: [...sets.values()].sort((a, b) => text.compare(a.name, b.name) || LANGS.indexOf(a.lang) - LANGS.indexOf(b.lang)),
    variants: (['normal', 'reverse'] as const).filter((v) => stack.some((e) => e.variant === v)),
  };
};

/** Filter, die ins Leere zeigen (letzte Karte eines Sets entfernt), gelten als „alle“. */
export const effectiveFilter = (stack: StackEntry[], filter: StackFilter, shareOf: ShareOf = noShare): StackFilter => {
  const lang = filter.lang !== 'all' && stack.some((e) => e.lang === filter.lang) ? filter.lang : 'all';
  const options = stackOptions(stack, lang);
  return {
    query: filter.query,
    lang,
    variant: filter.variant !== 'all' && options.variants.includes(filter.variant) ? filter.variant : 'all',
    set: options.sets.some((s) => s.key === filter.set) ? filter.set : 'all',
    meta: filter.meta && stack.some((e) => shareOf(e) !== null),
  };
};

export const filterStack = (stack: StackEntry[], filter: StackFilter, shareOf: ShareOf = noShare): StackEntry[] =>
  searchStack(stack, filter.query).filter(
    (e) =>
      (filter.lang === 'all' || e.lang === filter.lang) &&
      (filter.variant === 'all' || e.variant === filter.variant) &&
      (filter.set === 'all' || stackSetKey(e) === filter.set) &&
      (!filter.meta || shareOf(e) !== null)
  );

/**
 * Sortiert eine Kopie. Die Richtung gilt für das gewählte Merkmal; bei
 * Gleichstand folgen Set und Kartennummer immer aufsteigend. Karten ohne
 * Preis bzw. ohne Meta-Hinweis stehen in beiden Richtungen am Ende.
 */
export const sortStack = (
  stack: StackEntry[],
  sort: StackSort,
  priceOf: (e: StackEntry) => number | null,
  shareOf: ShareOf = noShare
): StackEntry[] => {
  // Der Stapel selbst hat die zuletzt gescannte Karte vorn.
  if (sort.key === 'scanned') return sort.direction === 'desc' ? stack : [...stack].reverse();
  const sign = sort.direction === 'asc' ? 1 : -1;
  const bySet = (a: StackEntry, b: StackEntry) =>
    text.compare(a.setName, b.setName) || LANGS.indexOf(a.lang) - LANGS.indexOf(b.lang);
  const byNumber = (a: StackEntry, b: StackEntry) => text.compare(a.localId, b.localId) || text.compare(a.variant, b.variant);
  const compare = (a: StackEntry, b: StackEntry): number => {
    switch (sort.key) {
      case 'price':
      case 'meta': {
        const valueOf = sort.key === 'meta' ? shareOf : priceOf;
        const [x, y] = [valueOf(a), valueOf(b)];
        if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
        return sign * (x - y);
      }
      case 'quantity':
        return sign * (a.quantity - b.quantity);
      case 'name':
        return sign * text.compare(a.name, b.name);
      case 'language':
        return sign * (LANGS.indexOf(a.lang) - LANGS.indexOf(b.lang));
      default:
        return sign * bySet(a, b);
    }
  };
  return [...stack].sort((a, b) => compare(a, b) || bySet(a, b) || byNumber(a, b));
};

/** Gespeicherte Sortierung prüfen. */
export const parseSort = (raw: string | null, fallback: StackSort): StackSort => {
  const [key, direction] = (raw ?? '').split(':');
  return key in DEFAULT_DIRECTION && (direction === 'asc' || direction === 'desc')
    ? { key: key as StackSortKey, direction }
    : fallback;
};
