import { useState } from 'react';
import type { StackEntry } from '../utils/scanStack';
import {
  effectiveFilter,
  filterStack,
  NO_FILTER,
  parseSort,
  sortStack,
  type ShareOf,
  type StackFilter,
  type StackSort,
} from '../utils/stackView';

// Filter und Sortierung einer Stapelliste. Die Sortierung bleibt über einen
// Neustart erhalten, Filter nicht – sonst schienen beim nächsten Öffnen
// Karten zu fehlen.

export const useStackView = (
  stack: StackEntry[],
  priceOf: (e: StackEntry) => number | null,
  storageKey: string,
  defaultSort: StackSort,
  /** Anteil an den Turnierdecks, falls die Liste Meta-Hinweise zeigt. */
  shareOf?: ShareOf
) => {
  const [rawFilter, setFilter] = useState<StackFilter>(NO_FILTER);
  const [sort, setSortState] = useState<StackSort>(() => {
    try {
      return parseSort(localStorage.getItem(storageKey), defaultSort);
    } catch {
      return defaultSort;
    }
  });
  const setSort = (next: StackSort) => {
    setSortState(next);
    try {
      localStorage.setItem(storageKey, `${next.key}:${next.direction}`);
    } catch {
      // Nur eine Bequemlichkeit.
    }
  };
  const filter = effectiveFilter(stack, rawFilter, shareOf);
  const shown = sortStack(filterStack(stack, filter, shareOf), sort, priceOf, shareOf);
  return { shown, filter, setFilter, sort, setSort };
};
