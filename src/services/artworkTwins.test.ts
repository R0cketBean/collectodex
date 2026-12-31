import { describe, expect, it } from 'vitest';
import table from '../data/artworkTwins.json';
import { artworkTwin } from './artworkTwins';

describe('Karten mit demselben Motiv', () => {
  it('nutzt für Deutsch und Englisch dieselbe Zuordnung', () => {
    expect(artworkTwin('de', 'xya', '24a')).toEqual({ base: 'https://images.pokemontcg.io/xy4/24a', lang: 'en' });
    expect(artworkTwin('en', 'xya', '24a')).toEqual(artworkTwin('de', 'xya', '24a'));
    expect(artworkTwin('ja', 'xya', '24a')).toBeUndefined();
  });

  it('kennzeichnet japanische Nachdrucke als japanisch, englische Fassungen als englisch', () => {
    const langs = new Set(Object.keys(table.ja.MC).map((n) => artworkTwin('ja', 'MC', n)?.lang));
    expect(langs).toContain('ja');
    expect(artworkTwin('ja', 'PCG4', '105')?.lang).toBe('en');
  });

  it('enthält nur Adressen der erlaubten Bildquellen', () => {
    const allowed = /^((en|ja)\/[\w.+-]+\/[\w.+-]+\/[\w!?%.-]+|https:\/\/images\.pokemontcg\.io\/[\w!?%/-]+|https:\/\/images\.scrydex\.com\/pokemon\/[\w-]+)$/;
    const paths = Object.values(table).flatMap((sets) => Object.values(sets).flatMap((cards) => Object.values<string>(cards)));
    expect(paths.length).toBeGreaterThan(4000);
    expect(paths.filter((p) => !allowed.test(p))).toEqual([]);
  });

  it('deckt alle alten japanischen Sets ab, die es auch auf Englisch gab', () => {
    for (const set of ['PMCG1', 'PMCG6', 'neo1', 'neo4', 'E1', 'E5', 'PCG1', 'PCG9'] as const) {
      expect(Object.keys(table.ja[set]).length).toBeGreaterThan(50);
    }
  });
});
