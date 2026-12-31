import { describe, expect, it } from 'vitest';
import table from '../data/japaneseSetCards.json';
import products from '../data/japaneseSetProducts.json';
import { JAPANESE_SET_NAMES } from '../data/japaneseSetNames';
import { japaneseSetCard, japaneseSetCards } from './japaneseSetCards';

describe('Kartenlisten japanischer Sets', () => {
  it('enthält nur benannte Sets und japanische Kartennamen', () => {
    for (const [id, names] of Object.entries(table)) {
      expect(JAPANESE_SET_NAMES[id], id).toBeTruthy();
      names.forEach((name, i) => {
        expect(name, `${id} ${i + 1}`).toMatch(/[ぁ-んァ-ヶ一-龠]/);
        expect(name.trim(), `${id} ${i + 1}`).toBe(name);
      });
    }
  });

  it('kennt zu jeder Karte genau ein eigenes Cardmarket-Produkt', () => {
    const count = (sets: Record<string, unknown[]>) => Object.fromEntries(Object.entries(sets).map(([id, list]) => [id, list.length]));
    expect(count(products)).toEqual(count(table));
    const ids = Object.values(products).flat();
    expect(ids.every((id) => id > 0)).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('ordnet Nummern und Kennungen zu', () => {
    expect(japaneseSetCards('S1W')).toHaveLength(68);
    expect(japaneseSetCard('S4a-265')?.card.name).toBe('ガラル デスバーン');
    expect(japaneseSetCard('S4a-266')).toBeUndefined();
    expect(japaneseSetCard('S4a-000')).toBeUndefined();
    expect(japaneseSetCards('BW1a')).toEqual([]);
  });
});
