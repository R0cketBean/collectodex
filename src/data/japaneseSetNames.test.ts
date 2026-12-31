import { describe, expect, it } from 'vitest';
import { isBogusJapaneseSet, JAPANESE_SET_ALIASES, JAPANESE_SET_NAMES, japaneseSetName, japaneseSetOrder } from './japaneseSetNames';

describe('Englische Namen japanischer Sets', () => {
  it('kennt die gängigen Sets', () => {
    expect(japaneseSetName('SV2a')).toBe('Pokémon Card 151');
    expect(japaneseSetName('PMCG3')).toBe('Mystery of the Fossils');
    expect(japaneseSetName('gibtsnicht')).toBeUndefined();
  });

  it('enthält keine leeren Namen und keine Set-Kürzel im Namen', () => {
    for (const [id, name] of Object.entries(JAPANESE_SET_NAMES)) {
      expect(name.trim(), id).toBe(name);
      expect(name.length, id).toBeGreaterThan(0);
      expect(name.toLowerCase().startsWith(`${id.toLowerCase()}:`), id).toBe(false);
    }
  });

  it('vergibt jeden Namen nur einmal', () => {
    const names = Object.entries(JAPANESE_SET_NAMES).filter(([id]) => !isBogusJapaneseSet(id)).map(([, name]) => name);
    expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([]);
  });

  it('erkennt chinesische Sets und leere Doppelgänger', () => {
    expect(['CS1a', 'CSA', 'SM1+', 'sm2+', 'SM4+'].every(isBogusJapaneseSet)).toBe(true);
    expect(['SM1p', 'S1a', 'SC', 'CP1', 'SV2a'].some(isBogusJapaneseSet)).toBe(false);
  });

  it('ordnet nach Erscheinen, unbekannte Sets als neueste', () => {
    expect(japaneseSetOrder('S8')).toBeLessThan(japaneseSetOrder('S8b'));
    expect(japaneseSetOrder('M99')).toBeGreaterThan(japaneseSetOrder('M6a'));
  });

  it('führt abweichende Schreibweisen nur für Sets mit Namen', () => {
    for (const id of Object.keys(JAPANESE_SET_ALIASES)) expect(JAPANESE_SET_NAMES[id], id).toBeTruthy();
  });
});
