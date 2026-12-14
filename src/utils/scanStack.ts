// Kartenscanner, Stapel-Modus (#171): gescannte Karten sammeln, Anzahl und
// Fassung anpassen, Gesamtwert sehen und am Ende gesammelt übernehmen.
// Reine Funktionen ohne React und Browser, damit sie testbar bleiben und
// später auch in einer mobilen App laufen können (#173).

import type { CatalogLang, CatalogVariant } from '../types/models';
import { isCardCondition, type CardCondition } from './cardCondition';
import { pickCatalogPrice, type PriceBasis } from './catalogSettings';

/** Der Scanner zeigt immer das günstigste Angebot („ab“) – das, was ein Stapel mindestens bringt. */
export const SCAN_PRICE_BASIS: PriceBasis = 'low';

export interface StackPrice {
  trend: number | null;
  low: number | null;
  avg30: number | null;
  reverseTrend: number | null;
  reverseLow: number | null;
  /** Fehlt bei Stapeln, die vor dieser Angabe gespeichert wurden. */
  reverseAvg30?: number | null;
  idProduct: number | null;
  /** Kein Preis, weil die Preisquelle die Karte verwechselt. */
  unclear?: true;
}

export interface StackEntry {
  /** Karte + Sprache + Fassung + Zustand; gleiche Karten werden zusammengezählt. */
  key: string;
  cardId: string;
  setId: string;
  setName: string;
  localId: string;
  name: string;
  image?: string;
  /** Verkleinertes eigenes Scan-Foto (Data-URL), wenn der Katalog kein Bild hat. */
  photo?: string;
  lang: CatalogLang;
  variant: CatalogVariant;
  /** Beim Sichten gewählter Zustand; ohne gilt der aus den Einstellungen. */
  condition?: CardCondition;
  quantity: number;
  /** Cardmarket-Preise; `null`, wenn keine bekannt sind, fehlt, solange sie laden. */
  price?: StackPrice | null;
  /** Selbst eingetragener Stückpreis (Sichten); hat Vorrang vor den Cardmarket-Werten. */
  ownPrice?: number;
  /** Ob es die Karte als Reverse Holo gibt (aus den Kartendetails). */
  hasReverse?: boolean;
}

export type NewStackEntry = Omit<StackEntry, 'key' | 'quantity'> & { quantity?: number };

export const stackKey = (e: Pick<StackEntry, 'cardId' | 'lang' | 'variant' | 'condition'>) =>
  `${e.lang}:${e.cardId}:${e.variant}${e.condition ? `:${e.condition}` : ''}`;

/** Exemplare einer Karte in dieser Fassung über alle Zustände. */
export const countCard = (stack: StackEntry[], card: Pick<StackEntry, 'cardId' | 'lang' | 'variant'>): number =>
  stack
    .filter((e) => e.cardId === card.cardId && e.lang === card.lang && e.variant === card.variant)
    .reduce((n, e) => n + e.quantity, 0);

/** Fügt eine Karte hinzu; liegt sie schon im Stapel, erhöht sich die Anzahl. Neueste zuerst. */
export const addToStack = (stack: StackEntry[], entry: NewStackEntry): StackEntry[] => {
  const key = stackKey(entry);
  const quantity = Math.max(1, Math.floor(entry.quantity ?? 1));
  const existing = stack.find((e) => e.key === key);
  if (existing) {
    const merged = { ...existing, quantity: existing.quantity + quantity };
    return [merged, ...stack.filter((e) => e.key !== key)];
  }
  return [{ ...entry, key, quantity }, ...stack];
};

/**
 * Was beim letzten Scan oder Klick mit der Karte geschah: neu im Stapel, Anzahl
 * erhöht oder als dieselbe liegende Karte erkannt und nicht noch einmal gezählt.
 */
export type CountKind = 'new' | 'more' | 'repeat';

/** Hinweis, wenn die Karte schon im Stapel lag; `null` bei einer neuen Karte. */
export const countNote = (kind: CountKind, quantity: number): string | null => {
  if (kind === 'more') return `Bereits im Stapel – Anzahl auf ${quantity} erhöht`;
  if (kind === 'repeat') {
    return `Bereits im Stapel (${quantity}×) – nicht noch einmal gezählt. Weiteres Exemplar? „Jetzt scannen“ klicken.`;
  }
  return null;
};

/** Anzahl setzen; 0 oder weniger entfernt die Karte. */
export const setQuantity = (stack: StackEntry[], key: string, quantity: number): StackEntry[] =>
  quantity < 1
    ? stack.filter((e) => e.key !== key)
    : stack.map((e) => (e.key === key ? { ...e, quantity: Math.floor(quantity) } : e));

/** Eigenen Stückpreis setzen; `null` nimmt ihn zurück. */
export const setOwnPrice = (stack: StackEntry[], key: string, ownPrice: number | null): StackEntry[] =>
  stack.map((e) => {
    if (e.key !== key) return e;
    const { ownPrice: _old, ...rest } = e;
    return ownPrice === null ? rest : { ...rest, ownPrice };
  });

/**
 * Fassung ändern; gibt es die Karte in der neuen Fassung schon, werden beide
 * zusammengelegt. Ein eigener Preis gilt nur für seine Fassung und entfällt.
 */
export const setVariant = (stack: StackEntry[], key: string, variant: CatalogVariant): StackEntry[] => {
  const entry = stack.find((e) => e.key === key);
  if (!entry || entry.variant === variant) return stack;
  const nextKey = stackKey({ ...entry, variant });
  const target = stack.find((e) => e.key === nextKey);
  if (target) {
    return stack
      .filter((e) => e.key !== key)
      .map((e) => (e.key === nextKey ? { ...e, quantity: e.quantity + entry.quantity } : e));
  }
  return setOwnPrice(stack, key, null).map((e) => (e.key === key ? { ...e, variant, key: nextKey } : e));
};

/**
 * Zustand ändern; gibt es die Karte in diesem Zustand schon, werden beide
 * zusammengelegt. `single` verschiebt nur ein Exemplar (das gerade gescannte).
 * Ein eigener Preis gilt nur für seinen Zustand. Er bleibt, wenn noch keiner
 * gewählt war, denn dann gehörte er schon zu diesem Exemplar.
 */
export const setCondition = (
  stack: StackEntry[],
  key: string,
  condition: CardCondition | undefined,
  single = false
): StackEntry[] => {
  const entry = stack.find((e) => e.key === key);
  if (!entry || entry.condition === condition) return stack;
  const { condition: _old, ownPrice, ...card } = entry;
  const moved = single ? 1 : entry.quantity;
  const rest = entry.quantity - moved;
  const keepPrice = rest === 0 && entry.condition === undefined && ownPrice !== undefined;
  const next: StackEntry = { ...card, ...(condition ? { condition } : {}), ...(keepPrice ? { ownPrice } : {}), quantity: moved };
  next.key = stackKey(next);
  const target = stack.find((e) => e.key === next.key);
  const merged = target ? { ...next, ...target, quantity: target.quantity + moved } : next;
  return stack
    .filter((e) => e !== target)
    .flatMap((e) => (e !== entry ? [e] : rest > 0 ? [merged, { ...entry, quantity: rest }] : [merged]));
};

/** Scan-Foto nachtragen; ein schon vorhandenes bleibt. */
export const setPhoto = (stack: StackEntry[], cardId: string, lang: CatalogLang, photo: string): StackEntry[] =>
  stack.map((e) => (e.cardId === cardId && e.lang === lang && !e.photo ? { ...e, photo } : e));

/** Preise nachtragen, sobald sie geladen sind. */
export const setPrice = (
  stack: StackEntry[],
  cardId: string,
  lang: CatalogLang,
  price: StackPrice | null,
  hasReverse: boolean
): StackEntry[] =>
  stack.map((e) => (e.cardId === cardId && e.lang === lang ? { ...e, price, hasReverse } : e));

/**
 * Stückpreis der gewählten Fassung nach Preisbasis (Vorgabe: günstigstes
 * Angebot). Ohne Reverse-Preis gilt der normale.
 */
export const unitPrice = (
  e: Pick<StackEntry, 'price' | 'variant'>,
  basis: PriceBasis = SCAN_PRICE_BASIS
): number | null => {
  if (!e.price) return null;
  const variant = e.variant === 'reverse' && e.price.reverseTrend !== null ? 'reverse' : 'normal';
  return pickCatalogPrice(e.price, basis, variant);
};

export interface StackTotals {
  /** Anzahl Karten (mit Mehrfachen). */
  cards: number;
  /** Summe nach Preisbasis. */
  value: number;
  /** Karten ohne bekannten Preis (zählen nicht zur Summe). */
  unpriced: number;
}

export const stackTotals = (stack: StackEntry[], basis: PriceBasis = SCAN_PRICE_BASIS): StackTotals =>
  stack.reduce<StackTotals>(
    (t, e) => {
      const price = unitPrice(e, basis);
      return {
        cards: t.cards + e.quantity,
        value: Math.round((t.value + (price ?? 0) * e.quantity) * 100) / 100,
        unpriced: t.unpriced + (price === null ? e.quantity : 0),
      };
    },
    { cards: 0, value: 0, unpriced: 0 }
  );

/** Gespeicherten Stapel prüfen (z. B. aus localStorage); Unbrauchbares fällt weg. */
export const parseStack = (raw: unknown): StackEntry[] => {
  if (!Array.isArray(raw)) return [];
  const isLang = (v: unknown): v is CatalogLang => v === 'de' || v === 'en' || v === 'ja';
  return raw.flatMap((e): StackEntry[] => {
    if (!e || typeof e !== 'object') return [];
    const r = e as Record<string, unknown>;
    const str = (k: string) => (typeof r[k] === 'string' ? (r[k] as string) : '');
    if (!str('cardId') || !str('setId') || !isLang(r.lang)) return [];
    const variant: CatalogVariant = r.variant === 'reverse' ? 'reverse' : 'normal';
    const quantity = typeof r.quantity === 'number' && r.quantity >= 1 ? Math.floor(r.quantity) : 1;
    const entry: StackEntry = {
      key: '',
      cardId: str('cardId'),
      setId: str('setId'),
      setName: str('setName'),
      localId: str('localId'),
      name: str('name'),
      image: str('image') || undefined,
      ...(str('photo').startsWith('data:image/') ? { photo: str('photo') } : {}),
      lang: r.lang,
      variant,
      ...(isCardCondition(r.condition) ? { condition: r.condition } : {}),
      quantity,
      price: r.price && typeof r.price === 'object' ? (r.price as StackPrice) : undefined,
      ...(typeof r.ownPrice === 'number' && Number.isFinite(r.ownPrice) && r.ownPrice >= 0 ? { ownPrice: r.ownPrice } : {}),
      hasReverse: typeof r.hasReverse === 'boolean' ? r.hasReverse : undefined,
    };
    return [{ ...entry, key: stackKey(entry) }];
  });
};
