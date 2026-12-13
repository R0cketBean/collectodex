import { useCallback, useEffect, useState } from 'react';
import { fetchMeta } from '../services/limitless';
import { fetchSet, mapLimit } from '../services/tcgdex';
import { metaUseOf, parseMeta, type EnglishSet, type MetaData, type MetaUse } from '../utils/metaUsage';
import type { StackEntry } from '../utils/scanStack';
import { logger } from '../utils/logger';

// Meta-Hinweis für den Sichten-Stapel: lädt höchstens einmal am Tag frische
// Decklisten und behält den letzten Stand, wenn das nicht klappt.

const META_KEY = 'collectodex_meta_usage';
const REFRESH_MS = 20 * 60 * 60 * 1000;
/** Nach einem Fehlschlag erst später wieder versuchen. */
const RETRY_MS = 15 * 60 * 1000;

let running: Promise<MetaData | null> | null = null;
let failedAt = 0;

const stored = (): MetaData | null => {
  try {
    return parseMeta(JSON.parse(localStorage.getItem(META_KEY) ?? 'null'));
  } catch {
    return null;
  }
};

/** Frischer Stand, sonst der letzte bekannte, sonst `null`. */
export const loadMeta = (now = Date.now()): Promise<MetaData | null> => {
  const last = stored();
  if (last && now - last.at < REFRESH_MS) return Promise.resolve(last);
  if (now - failedAt < RETRY_MS) return Promise.resolve(last);
  return (running ??= fetchMeta(now)
    .then((meta) => {
      try {
        localStorage.setItem(META_KEY, JSON.stringify(meta));
      } catch {
        // Dann gilt der Stand nur für diese Sitzung.
      }
      return meta as MetaData | null;
    })
    .catch((error) => {
      failedAt = now;
      logger.debug('[Meta] Decklisten nicht geladen:', error);
      return last;
    })
    .finally(() => {
      running = null;
    }));
};

const loadEnglishSet = async (setId: string): Promise<EnglishSet> => {
  const set = await fetchSet(setId, 'en');
  return { code: set.abbreviation?.official, names: Object.fromEntries(set.cards.map((c) => [c.localId, c.name])) };
};

export interface MetaUsage {
  meta: MetaData | null;
  metaOf: (entry: Pick<StackEntry, 'lang' | 'setId' | 'localId'>) => MetaUse | null;
}

export const useMetaUsage = (stack: StackEntry[], active: boolean): MetaUsage => {
  const [meta, setMeta] = useState<MetaData | null>(null);
  const [sets, setSets] = useState<Record<string, EnglishSet>>({});
  const wanted = active && stack.some((e) => e.lang !== 'ja');

  useEffect(() => {
    if (!wanted) return;
    let cancelled = false;
    // Der letzte Stand steht sofort da, ein frischer folgt.
    setMeta((m) => m ?? stored());
    void loadMeta().then((m) => !cancelled && m && setMeta(m));
    return () => {
      cancelled = true;
    };
  }, [wanted]);

  const setIds = [...new Set(stack.flatMap((e) => (e.lang === 'ja' ? [] : [e.setId])))].sort().join(' ');
  const hasMeta = meta !== null;
  useEffect(() => {
    if (!wanted || !hasMeta || !setIds) return;
    let cancelled = false;
    void mapLimit(setIds.split(' '), 4, async (id) => {
      const set = await loadEnglishSet(id);
      if (!cancelled) setSets((s) => (s[id] ? s : { ...s, [id]: set }));
    });
    return () => {
      cancelled = true;
    };
  }, [wanted, hasMeta, setIds]);

  const metaOf = useCallback<MetaUsage['metaOf']>(
    (e) => (meta && e.lang !== 'ja' ? metaUseOf(meta, sets[e.setId], e.localId) : null),
    [meta, sets]
  );
  return { meta, metaOf };
};
