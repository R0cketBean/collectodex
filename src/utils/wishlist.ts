// Wunschliste (#139): Katalogkarten, die man gern hätte, je Sprache und
// Fassung. Reine Funktionen ohne React und Speicher, damit sie testbar bleiben.

import type { CatalogLang, CatalogVariant } from '../types/models';
import type { PriceSummary } from '../services/tcgdex';
import { stackKey, type StackEntry } from './scanStack';

export interface Wish {
  cardId: string;
  setId: string;
  setName: string;
  localId: string;
  name: string;
  image?: string;
  lang: CatalogLang;
  variant: CatalogVariant;
  /** ISO-Zeitpunkt des Hinzufügens. */
  addedAt: string;
  /** ISO-Zeitpunkt der letzten Änderung des Zielpreises; fehlt, solange es keine gab. */
  updatedAt?: string;
  /** Freiwillig: ab diesem Preis ist die Karte interessant. */
  targetPrice?: number;
}

export type NewWish = Omit<Wish, 'addedAt' | 'updatedAt' | 'targetPrice'>;

export const wishKey = (w: Pick<Wish, 'cardId' | 'lang' | 'variant'>): string => stackKey(w);

const LANGS: CatalogLang[] = ['de', 'en', 'ja'];
const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === 'string' && v !== '';
const isPrice = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;

/** Bereinigt gespeicherte/importierte Daten; Unbrauchbares und Doppeltes fällt weg. */
export const coerceWishlist = (raw: unknown): Wish[] => {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: Wish[] = [];
  for (const w of raw) {
    if (!isObject(w) || !isText(w.cardId) || !isText(w.setId)) continue;
    const wish: Wish = {
      cardId: w.cardId,
      setId: w.setId,
      setName: isText(w.setName) ? w.setName : w.setId,
      localId: isText(w.localId) ? w.localId : '',
      name: isText(w.name) ? w.name : w.cardId,
      ...(isText(w.image) ? { image: w.image } : {}),
      lang: LANGS.includes(w.lang as CatalogLang) ? (w.lang as CatalogLang) : 'de',
      variant: w.variant === 'reverse' ? 'reverse' : 'normal',
      addedAt: isText(w.addedAt) ? w.addedAt : '',
      ...(isText(w.updatedAt) ? { updatedAt: w.updatedAt } : {}),
      ...(isPrice(w.targetPrice) ? { targetPrice: w.targetPrice } : {}),
    };
    const key = wishKey(wish);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(wish);
  }
  return result;
};

/** Setzt eine Karte vorn auf die Liste; steht sie schon darauf, bleibt alles, wie es ist. */
export const addWish = (list: Wish[], wish: NewWish, now = new Date()): Wish[] =>
  list.some((w) => wishKey(w) === wishKey(wish)) ? list : [{ ...wish, addedAt: now.toISOString() }, ...list];

export const removeWishes = (list: Wish[], keys: string[]): Wish[] => list.filter((w) => !keys.includes(wishKey(w)));

/**
 * Legt entfernte Wünsche samt Zielpreis wieder an ihre alte Stelle (Rückgängig).
 * Sie gelten als gerade geändert, damit ein Abgleich sie nicht erneut löscht.
 */
export const restoreWishes = (list: Wish[], before: Wish[], keys: string[], now = new Date()): Wish[] => {
  let result = list;
  before.forEach((wish, index) => {
    const key = wishKey(wish);
    if (!keys.includes(key) || result.some((w) => wishKey(w) === key)) return;
    result = [...result.slice(0, index), { ...wish, updatedAt: now.toISOString() }, ...result.slice(index)];
  });
  return result;
};

/** Zielpreis setzen; `null` entfernt ihn. */
export const setWishTarget = (list: Wish[], key: string, target: number | null, now = new Date()): Wish[] =>
  list.map((w) => {
    if (wishKey(w) !== key) return w;
    const { targetPrice: _old, ...unpriced } = w;
    const rest = { ...unpriced, updatedAt: now.toISOString() };
    return target !== null && isPrice(target) ? { ...rest, targetPrice: target } : rest;
  });

/** Fassungen einer Karte, die auf der Liste stehen. */
export const wishedVariants = (list: Wish[], cardId: string, lang: CatalogLang): CatalogVariant[] =>
  (['normal', 'reverse'] as const).filter((variant) =>
    list.some((w) => w.cardId === cardId && w.lang === lang && w.variant === variant)
  );

/**
 * Preis eines Wunsches: 30-Tage-Schnitt der Fassung, ersatzweise der Trend.
 * „ab“ bleibt außen vor: Das günstigste Angebot über alle Sprachen und
 * Zustände liegt oft weit unter dem, was man wirklich zahlt.
 */
export const wishPrice = (price: PriceSummary | null | undefined, variant: CatalogVariant): number | null =>
  !price ? null : variant === 'reverse' ? (price.reverseAvg30 ?? price.reverseTrend) : (price.avg30 ?? price.trend);

/** Zielpreis erreicht oder unterschritten. */
export const isTargetHit = (wish: Pick<Wish, 'targetPrice'>, price: number | null): boolean =>
  wish.targetPrice !== undefined && price !== null && price <= wish.targetPrice;

/** Für Suche, Filter und Sortierung, die der Stapel des Scanners schon mitbringt. */
export const wishEntries = (list: Wish[]): StackEntry[] =>
  list.map(({ addedAt: _a, updatedAt: _u, targetPrice: _t, ...w }) => ({ ...w, key: wishKey(w), quantity: 1 }));
