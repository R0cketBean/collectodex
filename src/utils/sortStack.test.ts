import { describe, expect, it } from 'vitest';
import { addToStack, type NewStackEntry, type StackEntry, type StackPrice } from './scanStack';
import { parseThreshold, sortByValue, sortStackCsv, sortTotals, sortVerdict } from './sortStack';

const price = (low: number | null, extra: Partial<StackPrice> = {}): StackPrice => ({
  trend: low === null ? null : low * 2,
  low,
  avg30: null,
  reverseTrend: null,
  reverseLow: null,
  idProduct: null,
  ...extra,
});
const card = (cardId: string, p: StackPrice | null | undefined, extra: Partial<NewStackEntry> = {}): NewStackEntry => ({
  cardId,
  setId: 'sv01',
  setName: 'Karmesin & Purpur',
  localId: cardId.split('-')[1],
  name: `Karte ${cardId}`,
  lang: 'de',
  variant: 'normal',
  price: p,
  ...extra,
});
const build = (...cards: NewStackEntry[]): StackEntry[] =>
  cards.reduce<StackEntry[]>((s, c) => addToStack(s, c), []);

describe('sortVerdict', () => {
  it('trennt am „ab“-Preis; die Grenze selbst lohnt sich', () => {
    expect(sortVerdict({ price: price(1), variant: 'normal' }, 1)).toBe('valuable');
    expect(sortVerdict({ price: price(0.99), variant: 'normal' }, 1)).toBe('bulk');
    expect(sortVerdict({ price: price(0.02), variant: 'normal' }, 1)).toBe('bulk');
  });

  it('nimmt den Trend, wenn kein Angebot bekannt ist', () => {
    expect(sortVerdict({ price: { ...price(null), trend: 3 }, variant: 'normal' }, 1)).toBe('valuable');
  });

  it('nutzt beim Reverse Holo den Reverse-Preis', () => {
    const p = price(0.1, { reverseTrend: 2, reverseLow: 1.5 });
    expect(sortVerdict({ price: p, variant: 'normal' }, 1)).toBe('bulk');
    expect(sortVerdict({ price: p, variant: 'reverse' }, 1)).toBe('valuable');
  });

  it('kennt „lädt noch“ und „ohne Preis“', () => {
    expect(sortVerdict({ price: undefined, variant: 'normal' }, 1)).toBe('loading');
    expect(sortVerdict({ price: null, variant: 'normal' }, 1)).toBe('unpriced');
  });
});

describe('sortByValue', () => {
  it('teuerste zuerst, ohne Preis ans Ende', () => {
    const s = build(card('sv01-1', price(0.02)), card('sv01-2', null), card('sv01-3', price(5)), card('sv01-4', undefined), card('sv01-5', price(1.2)));
    expect(sortByValue(s).map((e) => e.cardId)).toEqual(['sv01-3', 'sv01-5', 'sv01-1', 'sv01-4', 'sv01-2']);
  });

  it('ändert den Stapel selbst nicht', () => {
    const s = build(card('sv01-1', price(0.02)), card('sv01-2', price(5)));
    const before = s.map((e) => e.cardId);
    sortByValue(s);
    expect(s.map((e) => e.cardId)).toEqual(before);
  });
});

describe('sortTotals', () => {
  it('summiert beide Gruppen mit Anzahl und zählt Karten ohne Preis extra', () => {
    const s = build(
      card('sv01-1', price(0.02), { quantity: 10 }),
      card('sv01-2', price(1.5), { quantity: 2 }),
      card('sv01-3', price(0.5)),
      card('sv01-4', null, { quantity: 3 }),
      card('sv01-5', undefined)
    );
    expect(sortTotals(s, 1)).toEqual({
      valuable: { cards: 2, value: 3 },
      bulk: { cards: 11, value: 0.7 },
      unpriced: 4,
    });
  });

  it('folgt einer anderen Grenze', () => {
    const s = build(card('sv01-1', price(0.3)), card('sv01-2', price(0.6)));
    expect(sortTotals(s, 0.25).valuable.cards).toBe(2);
    expect(sortTotals(s, 1).valuable.cards).toBe(0);
  });
});

describe('parseThreshold', () => {
  it('liest deutsche und englische Schreibweisen', () => {
    expect(parseThreshold('1')).toBe(1);
    expect(parseThreshold('0,50')).toBe(0.5);
    expect(parseThreshold('2.5')).toBe(2.5);
    expect(parseThreshold(' 1,00 € ')).toBe(1);
  });

  it('lehnt Unlesbares ab', () => {
    expect(parseThreshold('')).toBeNull();
    expect(parseThreshold('abc')).toBeNull();
    expect(parseThreshold('-1')).toBeNull();
  });
});

describe('sortStackCsv', () => {
  it('schreibt eine Excel-taugliche Liste, nach Wert sortiert', () => {
    const s = build(
      card('sv01-1', price(0.02), { quantity: 3 }),
      card('sv01-2', price(1.5, { reverseTrend: 4, reverseLow: 2.25 }), { variant: 'reverse', name: 'Pikachu; "ex"' }),
      card('sv01-3', null, { lang: 'ja' })
    );
    const csv = sortStackCsv(s, 1);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv.slice(1).split('\r\n')).toEqual([
      'Name;Set;Nummer;Sprache;Reverse Holo;Anzahl;Stückpreis ab (EUR);Summe (EUR);Einstufung',
      '"Pikachu; ""ex""";Karmesin & Purpur;2;DE;ja;1;2,25;2,25;lohnt sich',
      'Karte sv01-1;Karmesin & Purpur;1;DE;nein;3;0,02;0,06;Bulk',
      'Karte sv01-3;Karmesin & Purpur;3;JP;nein;1;;;ohne Preis',
      '',
    ]);
  });
});
