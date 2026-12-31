// Preise für Karten, zu denen TCGdex keine nennt (japaneseSetCards.ts).
//
// Cardmarket stellt seine Preisübersicht täglich als Datei bereit: 16 MB,
// aufsteigend nach Produktnummer. Geladen wird nur der Ausschnitt mit den
// gesuchten Karten, meist 20–60 KB je Set: erst die Stelle per Halbierung
// suchen, dann lesen. Der Server erlaubt keinen Abruf aus dem Fenster heraus,
// deshalb liest das Hauptprogramm bzw. die iPhone-App (readPriceGuide).
// Ohne diese Schnittstelle (Browser, ältere App) bleiben die Preise leer.

import type { CardmarketPricing } from './tcgdex';

export type ReadPriceGuide = (start: number, length: number) => Promise<{ text: string; total: number }>;

const PROBE = 1024;
const CHUNK = 32 * 1024;
/** Weiter auseinanderliegende Produkte getrennt suchen, statt alles dazwischen zu laden. */
const MAX_GAP = 1000;
/** Danach neu laden; Cardmarket erneuert die Datei einmal am Tag. */
const TTL_MS = 12 * 60 * 60 * 1000;
/** Nach einem Fehler (offline) so lange nicht erneut versuchen. */
const RETRY_MS = 60 * 1000;

const ENTRY = /\{"idProduct":(\d+)[^{}]*\}/g;

/** Produktnummern in Gruppen teilen, die in der Datei nah beieinanderliegen. */
const blocks = (ids: number[]): [number, number][] => {
  const result: [number, number][] = [];
  for (const id of [...ids].sort((a, b) => a - b)) {
    const last = result[result.length - 1];
    if (last && id - last[1] <= MAX_GAP) last[1] = id;
    else result.push([id, id]);
  }
  return result;
};

/** Preise der Produkte aus der Datei lesen; unbekannte fehlen im Ergebnis. */
export const readPrices = async (ids: number[], read: ReadPriceGuide): Promise<Map<number, CardmarketPricing>> => {
  const wanted = new Set(ids);
  const prices = new Map<number, CardmarketPricing>();
  if (wanted.size === 0) return prices;
  const head = await read(0, PROBE);
  // „+0100“ → „+01:00“, sonst liest Safari das Datum nicht.
  const updated = /"createdAt":"([^"]+)"/.exec(head.text)?.[1].replace(/([+-]\d\d)(\d\d)$/, '$1:$2');

  await Promise.all(
    blocks(ids).map(async ([first, last]) => {
      // `low` liegt immer vor dem ersten gesuchten Eintrag.
      let low = 0;
      let high = head.total;
      while (high - low > CHUNK) {
        const middle = Math.floor((low + high) / 2);
        const id = /\{"idProduct":(\d+)/.exec((await read(middle, PROBE)).text)?.[1];
        if (id !== undefined && Number(id) < first) low = middle;
        else high = middle;
      }
      let rest = '';
      for (let at = low; at < head.total; at += CHUNK) {
        const text = rest + (await read(at, Math.min(CHUNK, head.total - at))).text;
        let end = 0;
        let seen = 0;
        for (const match of text.matchAll(ENTRY)) {
          end = match.index + match[0].length;
          seen = Number(match[1]);
          if (!wanted.has(seen)) continue;
          const { idProduct, avg, low: cheapest, trend, avg1, avg7, avg30 } = JSON.parse(match[0]) as CardmarketPricing;
          // Die „-holo“-Felder meinen Reverse Holo; das gibt es in diesen Sets nicht.
          prices.set(seen, { idProduct, unit: 'EUR', updated, avg, low: cheapest, trend, avg1, avg7, avg30 });
        }
        if (seen >= last) break;
        rest = text.slice(end);
      }
    })
  );
  return prices;
};

const loaded = new Map<string, { until: number; prices: Promise<Map<number, CardmarketPricing>> }>();

/** Preise eines Sets, einmal je Sitzung bzw. halben Tag geladen. Schlägt nie fehl. */
export const setPrices = (setId: string, ids: number[]): Promise<Map<number, CardmarketPricing>> => {
  const read = typeof window !== 'undefined' ? window.electronAPI?.readPriceGuide : undefined;
  if (!read) return Promise.resolve(new Map());
  const known = loaded.get(setId);
  if (known && known.until > Date.now()) return known.prices;
  const entry = {
    until: Date.now() + TTL_MS,
    prices: readPrices(ids, read).catch(() => {
      entry.until = Date.now() + RETRY_MS;
      return new Map<number, CardmarketPricing>();
    }),
  };
  loaded.set(setId, entry);
  return entry.prices;
};
