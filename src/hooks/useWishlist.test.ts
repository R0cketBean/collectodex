// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addWish, type NewWish } from '../utils/wishlist';

const KEY = 'collectodex_wishlist';
const wish = (cardId: string): NewWish => ({
  cardId, setId: 'a', setName: 'A', localId: '1', name: cardId, lang: 'de', variant: 'normal',
});
const stored = () => JSON.parse(localStorage.getItem(KEY) ?? '[]').map((w: { cardId: string }) => w.cardId);

describe('useWishlist', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.resetModules();
  });

  it('überschreibt die gespeicherte Liste nicht, wenn sie beim ersten Klick noch lädt', async () => {
    localStorage.setItem(KEY, JSON.stringify([{ ...wish('alt'), addedAt: 'x' }]));
    const { updateWishlist, loadWishlist } = await import('./useWishlist');
    updateWishlist((l) => addWish(l, wish('neu')));
    await loadWishlist();
    await vi.waitFor(() => expect(stored()).toEqual(['neu', 'alt']));
  });

  it('liefert dem Backup die gespeicherte Liste, auch ohne offene Seite', async () => {
    localStorage.setItem(KEY, JSON.stringify([{ ...wish('alt'), addedAt: 'x' }]));
    const { loadWishlist } = await import('./useWishlist');
    expect((await loadWishlist()).map((w) => w.cardId)).toEqual(['alt']);
  });

  it('behält eine Wiederherstellung, auch wenn das Laden später fertig wird', async () => {
    localStorage.setItem(KEY, JSON.stringify([{ ...wish('alt'), addedAt: 'x' }]));
    const { loadWishlist, replaceWishlist } = await import('./useWishlist');
    const pending = loadWishlist();
    replaceWishlist([{ ...wish('backup'), addedAt: 'x' }]);
    expect((await pending).map((w) => w.cardId)).toEqual(['backup']);
  });
});
