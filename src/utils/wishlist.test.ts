import { describe, expect, it } from 'vitest';
import type { PriceSummary } from '../services/tcgdex';
import { validateBackup, wrapBackup } from './backup';
import {
  addWish,
  coerceWishlist,
  isTargetHit,
  removeWishes,
  restoreWishes,
  setWishTarget,
  wishedVariants,
  wishKey,
  wishPrice,
  type NewWish,
  type Wish,
} from './wishlist';

const card = (cardId: string, extra: Partial<NewWish> = {}): NewWish => ({
  cardId,
  setId: cardId.split('-')[0],
  setName: 'Testset',
  localId: cardId.split('-')[1],
  name: `Karte ${cardId}`,
  lang: 'de',
  variant: 'normal',
  ...extra,
});
const list = ['a-1', 'a-2', 'a-3'].reduce<Wish[]>((l, id) => addWish(l, card(id)), []);
const ids = (l: Wish[]) => l.map((w) => w.cardId);

describe('Wunschliste', () => {
  it('setzt neue Wünsche nach vorn und jeden nur einmal; Sprache und Fassung zählen getrennt', () => {
    expect(ids(list)).toEqual(['a-3', 'a-2', 'a-1']);
    expect(addWish(list, card('a-2'))).toBe(list);
    const more = addWish(addWish(list, card('a-2', { variant: 'reverse' })), card('a-2', { lang: 'ja' }));
    expect(more).toHaveLength(5);
    expect(wishedVariants(more, 'a-2', 'de')).toEqual(['normal', 'reverse']);
    expect(wishedVariants(more, 'a-2', 'ja')).toEqual(['normal']);
    expect(wishedVariants(more, 'a-2', 'en')).toEqual([]);
  });

  it('stellt einen entfernten Wunsch samt Zielpreis an alter Stelle wieder her', () => {
    const before = setWishTarget(list, wishKey(card('a-2')), 4.5);
    const keys = [wishKey(card('a-2'))];
    const after = removeWishes(before, keys);
    expect(ids(after)).toEqual(['a-3', 'a-1']);
    const now = new Date(2027, 0, 1);
    const at = now.toISOString();
    expect(restoreWishes(after, before, keys, now)).toEqual(before.map((w) => (keys.includes(wishKey(w)) ? { ...w, updatedAt: at } : w)));
    expect(restoreWishes(before, before, keys)).toEqual(before);
  });

  it('setzt und entfernt den Zielpreis', () => {
    const key = wishKey(card('a-1'));
    const withTarget = setWishTarget(list, key, 2);
    expect(withTarget[2].targetPrice).toBe(2);
    expect('targetPrice' in setWishTarget(withTarget, key, null)[2]).toBe(false);
    expect('targetPrice' in setWishTarget(withTarget, key, 0)[2]).toBe(false);
  });

  it('nimmt Schnitt, sonst Trend, nie „ab“ – je Fassung', () => {
    const p = { trend: 3, low: 0.02, avg30: 2.5, reverseTrend: 6, reverseLow: 0.02, reverseAvg30: null } as PriceSummary;
    expect(wishPrice(p, 'normal')).toBe(2.5);
    expect(wishPrice(p, 'reverse')).toBe(6);
    expect(wishPrice({ ...p, avg30: null, trend: null }, 'normal')).toBeNull();
    expect(wishPrice({ ...p, reverseTrend: null }, 'reverse')).toBeNull();
    expect(wishPrice(null, 'normal')).toBeNull();
  });

  it('meldet den Zielpreis ab Gleichstand, nie ohne Preis oder Ziel', () => {
    expect(isTargetHit({ targetPrice: 2.5 }, 2.5)).toBe(true);
    expect(isTargetHit({ targetPrice: 2.5 }, 2.51)).toBe(false);
    expect(isTargetHit({ targetPrice: 2.5 }, null)).toBe(false);
    expect(isTargetHit({}, 0.1)).toBe(false);
  });

  it('bereinigt fremde Daten', () => {
    expect(coerceWishlist({})).toEqual([]);
    const clean = coerceWishlist([null, 'x', { cardId: 'a-1' }, { cardId: 'a-1', setId: 'a', lang: 'xx', targetPrice: -3 }, { cardId: 'a-1', setId: 'a' }]);
    expect(clean).toHaveLength(1);
    expect(clean[0]).toMatchObject({ lang: 'de', variant: 'normal', name: 'a-1' });
    expect(clean[0].targetPrice).toBeUndefined();
    expect(coerceWishlist(JSON.parse(JSON.stringify(list)))).toEqual(list);
  });
});

describe('Wunschliste im Backup', () => {
  it('übersteht Export und Import', () => {
    const wishlist = setWishTarget(list, wishKey(card('a-1')), 9);
    const result = validateBackup(JSON.parse(JSON.stringify(wrapBackup({ categories: [], items: [], wishlist }))));
    expect(result.ok && result.data.wishlist).toEqual(wishlist);
  });

  it('fehlt in älteren Sicherungen, damit die vorhandene Liste bleibt', () => {
    const result = validateBackup({ categories: [], items: [] });
    expect(result.ok && 'wishlist' in result.data).toBe(false);
  });
});
