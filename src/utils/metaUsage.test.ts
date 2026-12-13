import { describe, expect, it } from 'vitest';
import { formatShare, metaUseOf, parseMeta, summarizeDecks, type Decklist, type EnglishSet } from './metaUsage';

const deck = (pokemon: Array<[string, string, string, number]>, trainer: Array<[string, number]> = [], energy: Array<[string, number]> = []): Decklist => ({
  pokemon: pokemon.map(([name, set, number, count]) => ({ name, set, number, count })),
  trainer: trainer.map(([name, count]) => ({ name, set: 'MEG', number: '1', count })),
  energy: energy.map(([name, count]) => ({ name, set: 'MEE', number: '1', count })),
});
const PAR: EnglishSet = {
  code: 'PAR',
  names: { '040': 'Palkia', '160': 'Counter Catcher', '171': "Professor Turo's Scenario", '159': 'Luxurious Cape', '001': 'Surskit' },
};

describe('summarizeDecks', () => {
  const meta = summarizeDecks(
    [
      deck([['Palkia', 'PAR', '40', 2]], [['Counter Catcher', 4]], [['Water Energy', 9], ['Prism Energy', 1]]),
      deck([['Palkia', 'SSP', '50', 1]], [['Counter Catcher', 2], ['Professor Turo’s Scenario', 1]]),
      {},
    ],
    1,
    1000
  );

  it('zählt Anteil und Stückzahl je Deck, leere Listen nicht', () => {
    expect(meta.decks).toBe(2);
    expect(metaUseOf(meta, PAR, '160')).toEqual({ share: 1, copies: 3 });
  });

  it('zählt bei Pokémon nur genau diesen Druck', () => {
    expect(metaUseOf(meta, PAR, '040')).toEqual({ share: 0.5, copies: 2 });
    expect(metaUseOf(meta, { code: 'SVI', names: { '040': 'Palkia' } }, '040')).toBeNull();
  });

  it('erkennt Trainerkarten auch als Nachdruck aus anderen Sets und trotz anderem Apostroph', () => {
    expect(metaUseOf(meta, { names: { '9': 'Counter Catcher' } }, '9')?.share).toBe(1);
    expect(metaUseOf(meta, PAR, '171')?.share).toBe(0.5);
  });

  it('lässt Basis-Energien weg, Spezial-Energien nicht', () => {
    const energy = { code: 'X', names: { '1': 'Basic Water Energy', '2': 'Water Energy', '3': 'Prism Energy' } };
    expect(['1', '2', '3'].map((n) => metaUseOf(meta, energy, n)?.share ?? null)).toEqual([null, null, 0.5]);
  });

  it('zeigt kaum gespielte oder unbekannte Karten nicht an', () => {
    const decks = Array.from({ length: 100 }, (_, i) => deck([], [['Counter Catcher', 1], ...(i === 0 ? [['Luxurious Cape', 1] as [string, number]] : [])]));
    const rare = summarizeDecks(decks, 1, 0);
    expect(metaUseOf(rare, PAR, '159')).toBeNull();
    expect(metaUseOf(rare, PAR, '001')).toBeNull();
    expect(metaUseOf(rare, undefined, '160')).toBeNull();
  });
});

describe('parseMeta', () => {
  it('verwirft Unbrauchbares', () => {
    expect([null, 'x', {}, { at: 1, decks: 0, tournaments: 1, uses: {} }].map(parseMeta)).toEqual([null, null, null, null]);
    expect(parseMeta({ at: 1, decks: 5, tournaments: 1, uses: {} })).not.toBeNull();
  });
});

it('zeigt Anteile lesbar an', () => {
  expect([0.1234, 0.0251, 1].map(formatShare)).toEqual(['12 %', '2,5 %', '100 %']);
});
