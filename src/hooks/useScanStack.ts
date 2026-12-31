import { useCallback, useEffect, useState } from 'react';
import { fetchCard, mapLimit, summarizePricing } from '../services/tcgdex';
import type { CatalogLang, CatalogVariant } from '../types/models';
import {
  addToStack,
  parseStack,
  setOwnPrice,
  setPhoto,
  setPrice,
  setQuantity,
  setCondition,
  setVariant,
  type NewStackEntry,
  type StackEntry,
} from '../utils/scanStack';
import type { CardCondition } from '../utils/cardCondition';
import { importIntoStack, type ImportedEntry } from '../utils/sortStackImport';

// Stapel des Kartenscanners (#171). Bleibt bis zum Übernehmen oder Leeren
// erhalten, auch über einen Neustart (localStorage dieses Rechners).
// Der Sichten-Modus hat einen eigenen Stapel unter eigenem Schlüssel.

export const COLLECT_STACK_KEY = 'collectodex_scanner_stack';
export const SORT_STACK_KEY = 'collectodex_scanner_sort_stack';

/** Gespeicherter Stapel, auch ohne offenen Scanner (Backup). */
export const loadStack = (storageKey: string): StackEntry[] => {
  try {
    return parseStack(JSON.parse(localStorage.getItem(storageKey) ?? '[]'));
  } catch {
    return [];
  }
};

/** Stapel speichern; `false`, wenn der Speicher ihn auch ohne Fotos nicht annimmt. */
export const saveStack = (storageKey: string, stack: StackEntry[]): boolean => {
  try {
    localStorage.setItem(storageKey, JSON.stringify(stack));
    return true;
  } catch {
    // Speicher voll: lieber ohne Fotos sichern als den Stapel verlieren.
    try {
      localStorage.setItem(storageKey, JSON.stringify(stack.map(({ photo: _photo, ...e }) => e)));
      return true;
    } catch {
      return false;
    }
  }
};

const REPLACED = 'collectodex:stack-replaced';

/**
 * Tauscht einen Stapel von außen aus (Abgleich, Import, Rückgängig). Ein offener
 * Scanner übernimmt ihn, sonst schriebe er gleich wieder seinen alten Stand darüber.
 */
export const replaceStack = (storageKey: string, stack: StackEntry[]): boolean => {
  if (!saveStack(storageKey, stack)) return false;
  window.dispatchEvent(new CustomEvent(REPLACED, { detail: { storageKey, stack } }));
  return true;
};

export const useScanStack = (storageKey: string = COLLECT_STACK_KEY) => {
  const [stack, setStack] = useState<StackEntry[]>(() => loadStack(storageKey));

  useEffect(() => {
    // Ohne Speicher lebt der Stapel nur bis zum Schließen.
    saveStack(storageKey, stack);
  }, [stack, storageKey]);

  useEffect(() => {
    const onReplaced = (event: Event) => {
      const { detail } = event as CustomEvent<{ storageKey: string; stack: StackEntry[] }>;
      if (detail.storageKey === storageKey) setStack(detail.stack);
    };
    window.addEventListener(REPLACED, onReplaced);
    return () => window.removeEventListener(REPLACED, onReplaced);
  }, [storageKey]);

  // Preise und Reverse-Fassung laden und bei allen Zeilen der Karte eintragen.
  // `refresh`: alte Preise behalten, wenn der Katalog gerade nicht erreichbar ist.
  const loadPrice = useCallback((entry: Pick<StackEntry, 'cardId' | 'lang'>, refresh = false) =>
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
          ...(p.unclear ? { unclear: p.unclear } : {}),
        };
        // Auch ohne Preis behalten, wenn das Produkt bekannt ist: Der Cardmarket-Link braucht es.
        const known = price.trend !== null || price.low !== null || price.idProduct !== null || Boolean(p.unclear);
        const hasReverse = !ja && (Boolean(detail.variants?.reverse) || price.reverseTrend !== null);
        setStack((s) => setPrice(s, entry.cardId, entry.lang, known ? price : null, hasReverse));
      })
      .catch(() => {
        if (refresh) return;
        // Schon bekannte Preise (zweites Exemplar, Import) bleiben stehen.
        setStack((s) =>
          s.map((e) =>
            e.cardId === entry.cardId && e.lang === entry.lang && e.price === undefined
              ? { ...e, price: null, hasReverse: false }
              : e
          )
        );
      }), []);

  const add = useCallback(
    (entry: NewStackEntry) => {
      setStack((s) => addToStack(s, entry));
      if (entry.hasReverse === undefined || entry.price === undefined) void loadPrice(entry);
    },
    [loadPrice]
  );

  // CSV-Import: Karten übernehmen und fehlende Preise schonend nachladen.
  const importEntries = useCallback(
    (entries: ImportedEntry[], mode: 'add' | 'replace') => {
      setStack((s) => importIntoStack(s, entries, mode));
      const cards = new Map(entries.map((e) => [`${e.lang}:${e.cardId}`, { cardId: e.cardId, lang: e.lang }]));
      void mapLimit([...cards.values()], 6, (e) => loadPrice(e));
    },
    [loadPrice]
  );

  // Beim Öffnen die Preise des gespeicherten Stapels auffrischen.
  useEffect(() => {
    const seen = new Set<string>();
    for (const e of loadStack(storageKey)) {
      const id = `${e.lang}:${e.cardId}`;
      if (!seen.has(id)) {
        seen.add(id);
        void loadPrice(e, true);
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
    setCondition: useCallback(
      (key: string, condition: CardCondition | undefined, single = false) =>
        setStack((s) => setCondition(s, key, condition, single)),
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
    importEntries,
    /** Ganzen Stapel zurücksetzen, z. B. für „Rückgängig“. */
    restore: setStack,
    clear: useCallback(() => setStack([]), []),
  };
};
