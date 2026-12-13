import { useCallback, useEffect, useState } from 'react';
import { fetchCard, summarizePricing } from '../services/tcgdex';
import type { CatalogLang, CatalogVariant } from '../types/models';
import {
  addToStack,
  parseStack,
  setOwnPrice,
  setPhoto,
  setPrice,
  setQuantity,
  setVariant,
  type NewStackEntry,
  type StackEntry,
} from '../utils/scanStack';

// Stapel des Kartenscanners (#171). Bleibt bis zum Übernehmen oder Leeren
// erhalten, auch über einen Neustart (localStorage dieses Rechners).
// Der Sichten-Modus hat einen eigenen Stapel unter eigenem Schlüssel.

export const COLLECT_STACK_KEY = 'collectodex_scanner_stack';
export const SORT_STACK_KEY = 'collectodex_scanner_sort_stack';

const load = (storageKey: string): StackEntry[] => {
  try {
    return parseStack(JSON.parse(localStorage.getItem(storageKey) ?? '[]'));
  } catch {
    return [];
  }
};

export const useScanStack = (storageKey: string = COLLECT_STACK_KEY) => {
  const [stack, setStack] = useState<StackEntry[]>(() => load(storageKey));

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(stack));
    } catch {
      // Speicher voll: lieber ohne Fotos sichern als den Stapel verlieren.
      try {
        localStorage.setItem(storageKey, JSON.stringify(stack.map(({ photo: _photo, ...e }) => e)));
        return;
      } catch {
        // Auch das ging nicht.
      }
      // Ohne Speicher lebt der Stapel nur bis zum Schließen.
    }
  }, [stack, storageKey]);

  // Preise und Reverse-Fassung laden und bei allen Zeilen der Karte eintragen.
  // `refresh`: alte Preise behalten, wenn der Katalog gerade nicht erreichbar ist.
  const loadPrice = useCallback((entry: Pick<StackEntry, 'cardId' | 'lang'>, refresh = false) => {
    fetchCard(entry.cardId, undefined, entry.lang)
      .then((detail) => {
        // Gleiche Preisregeln wie Kartenansicht und Treffer (summarizePricing).
        const p = summarizePricing(detail);
        // Japanische Sets haben keine Reverse-Holo-Fassungen.
        const ja = entry.lang === 'ja';
        const price = {
          trend: p.trend,
          low: p.low,
          avg30: p.avg30,
          reverseTrend: ja ? null : p.reverseTrend,
          reverseLow: ja ? null : p.reverseLow,
          reverseAvg30: ja ? null : p.reverseAvg30,
          idProduct: p.idProduct,
        };
        const known = price.trend !== null || price.low !== null;
        const hasReverse = !ja && (Boolean(detail.variants?.reverse) || price.reverseTrend !== null);
        setStack((s) => setPrice(s, entry.cardId, entry.lang, known ? price : null, hasReverse));
      })
      .catch(() => !refresh && setStack((s) => setPrice(s, entry.cardId, entry.lang, null, false)));
  }, []);

  const add = useCallback(
    (entry: NewStackEntry) => {
      setStack((s) => addToStack(s, entry));
      if (entry.hasReverse === undefined || entry.price === undefined) loadPrice(entry);
    },
    [loadPrice]
  );

  // Beim Öffnen die Preise des gespeicherten Stapels auffrischen.
  useEffect(() => {
    const seen = new Set<string>();
    for (const e of load(storageKey)) {
      const id = `${e.lang}:${e.cardId}`;
      if (!seen.has(id)) {
        seen.add(id);
        loadPrice(e, true);
      }
    }
  }, [loadPrice, storageKey]);

  return {
    stack,
    add,
    setQuantity: useCallback((key: string, quantity: number) => setStack((s) => setQuantity(s, key, quantity)), []),
    setVariant: useCallback(
      (key: string, variant: CatalogVariant) => setStack((s) => setVariant(s, key, variant)),
      []
    ),
    setOwnPrice: useCallback(
      (key: string, ownPrice: number | null) => setStack((s) => setOwnPrice(s, key, ownPrice)),
      []
    ),
    setPhoto: useCallback(
      (cardId: string, lang: CatalogLang, photo: string) => setStack((s) => setPhoto(s, cardId, lang, photo)),
      []
    ),
    remove: useCallback((key: string) => setStack((s) => s.filter((e) => e.key !== key)), []),
    removeMany: useCallback((keys: string[]) => setStack((s) => s.filter((e) => !keys.includes(e.key))), []),
    clear: useCallback(() => setStack([]), []),
  };
};
