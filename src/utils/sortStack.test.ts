import { describe, expect, it } from 'vitest';
import { addToStack, parseStack, setOwnPrice, setVariant, type NewStackEntry, type StackEntry, type StackPrice } from './scanStack';
import { DEFAULT_CATALOG_SETTINGS } from './catalogSettings';
import { isPriceUnsure, parseThreshold, sortByValue, sortPrice, sortStackCsv, sortTotals, sortVerdict } from './sortStack';

// `avg30` zählt; „ab“ ist absichtlich viel niedriger, der Trend höher.
const price = (avg30: number | null, extra: Partial<StackPrice> = {}): StackPrice => ({
  trend: avg30 === null ? null : avg30 * 2,
  low: avg30 === null ? null : 0.02,
  avg30,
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
  it('trennt am 30-Tage-Schnitt, nicht an „ab“; die Grenze selbst lohnt sich', () => {
    expect(sortVerdict({ price: price(1), variant: 'normal' }, 1)).toBe('valuable');
    expect(sortVerdict({ price: price(0.99), variant: 'normal' }, 1)).toBe('bulk');
    expect(sortVerdict({ price: price(0.02), variant: 'normal' }, 1)).toBe('bulk');
  });

  it('nimmt den Trend, wenn kein Schnitt bekannt ist', () => {
    expect(sortVerdict({ price: { ...price(null), trend: 3 }, variant: 'normal' }, 1)).toBe('valuable');
  });

  it('nutzt beim Reverse Holo den Reverse-Preis', () => {
    const p = price(0.1, { reverseTrend: 0.5, reverseLow: 0.02, reverseAvg30: 1.5 });
    expect(sortVerdict({ price: p, variant: 'normal' }, 1)).toBe('bulk');
    expect(sortVerdict({ price: p, variant: 'reverse' }, 1)).toBe('valuable');
  });

  it('kennt „lädt noch“ und „ohne Preis“', () => {
    expect(sortVerdict({ price: undefined, variant: 'normal' }, 1)).toBe('loading');
    expect(sortVerdict({ price: null, variant: 'normal' }, 1)).toBe('unpriced');
  });
});

describe('sortPrice', () => {
  it('fällt von Schnitt auf Trend auf „ab“ zurück', () => {
    const none = price(null);
    expect(sortPrice({ price: price(0.58), variant: 'normal' })).toEqual({ value: 0.58, source: 'avg30' });
    expect(sortPrice({ price: { ...none, trend: 0.4, low: 0.02 }, variant: 'normal' })).toEqual({ value: 0.4, source: 'trend' });
    expect(sortPrice({ price: { ...none, low: 0.02 }, variant: 'normal' })).toEqual({ value: 0.02, source: 'low' });
    expect(sortPrice({ price: none, variant: 'normal' })).toBeNull();
  });

  it('nimmt bei alten Stapeln ohne Reverse-Schnitt den Reverse-Trend', () => {
    expect(sortPrice({ price: price(0.1, { reverseTrend: 2 }), variant: 'reverse' })).toEqual({ value: 2, source: 'trend' });
  });

  it('gibt dem eigenen Preis Vorrang, auch 0 € und ohne Cardmarket-Preis', () => {
    expect(sortPrice({ price: price(3), variant: 'normal', ownPrice: 0 })).toEqual({ value: 0, source: 'own' });
    expect(sortVerdict({ price: null, variant: 'normal', ownPrice: 2 }, 1)).toBe('valuable');
    expect(sortVerdict({ price: undefined, variant: 'normal', ownPrice: 2 }, 1)).toBe('valuable');
  });
});

describe('Einstellung „ab“', () => {
  it('rechnet Einstufung, Reihenfolge, Summe und CSV mit dem günstigsten Angebot', () => {
    const s = build(card('sv01-1', price(3, { low: 0.5 })), card('sv01-2', price(1.2, { low: 1 })));
    expect(sortVerdict(s[1], 1, 'low')).toBe('bulk');
    expect(sortVerdict(s[1], 1, 'avg30')).toBe('valuable');
    expect(sortByValue(s, 'low').map((e) => e.cardId)).toEqual(['sv01-2', 'sv01-1']);
    expect(sortTotals(s, 1, 'low')).toMatchObject({ valuable: { cards: 1, value: 1 }, bulk: { cards: 1, value: 0.5 } });
    expect(sortStackCsv(s, 1, 'low')).toContain(';1;0,50;0,50;Bulk;ab;;0,50;6,00;3,00;Preis unsicher;;sv01-1\r\n');
  });

  it('nimmt Reverse-„ab“, ohne Angebot den Trend, und lässt dem eigenen Preis Vorrang', () => {
    const p = price(0.1, { reverseTrend: 2, reverseLow: 0.3, reverseAvg30: 1.5 });
    expect(sortPrice({ price: p, variant: 'reverse' }, 'low')).toEqual({ value: 0.3, source: 'low' });
    expect(sortPrice({ price: { ...price(null), trend: 3 }, variant: 'normal' }, 'low')).toEqual({ value: 3, source: 'trend' });
    expect(sortPrice({ price: p, variant: 'normal', ownPrice: 9 }, 'low')).toEqual({ value: 9, source: 'own' });
  });
});

describe('isPriceUnsure', () => {
  const unsure = (low: number, avg30: number, ownPrice?: number) =>
    isPriceUnsure({ price: price(avg30, { low }), variant: 'normal', ownPrice });

  it('meldet großen Abstand, aber nicht bei Centkarten', () => {
    expect(unsure(0.02, 2.71)).toBe(true);
    expect(unsure(0.02, 0.15)).toBe(false);
    expect(unsure(1, 3)).toBe(false);
  });

  it('schweigt, sobald ein eigener Preis eingetragen ist', () => {
    expect(unsure(0.02, 2.71, 1.5)).toBe(false);
  });
});

describe('eigener Preis im Stapel', () => {
  it('übersteht Speichern, Laden und ein weiteres Exemplar', () => {
    const [e] = build(card('sv01-1', price(0.1)));
    const saved = parseStack(JSON.parse(JSON.stringify(setOwnPrice([e], e.key, 1.5))));
    expect(addToStack(saved, card('sv01-1', price(0.1)))[0]).toMatchObject({ ownPrice: 1.5, quantity: 2 });
  });

  it('lässt sich zurücknehmen und gilt nur für seine Fassung', () => {
    const [e] = build(card('sv01-1', price(0.1)));
    const own = setOwnPrice([e], e.key, 1.5);
    expect(setOwnPrice(own, e.key, null)[0]).not.toHaveProperty('ownPrice');
    expect(setVariant(own, e.key, 'reverse')[0]).not.toHaveProperty('ownPrice');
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
  const stack = () =>
    build(
      card('sv01-1', price(0.02), { quantity: 3 }),
      card('sv01-2', price(1.5, { reverseTrend: 4, reverseLow: 0.1, reverseAvg30: 2.25, idProduct: 812345 }), {
        variant: 'reverse',
        condition: 'lp',
        name: 'Pikachu; "ex"',
      }),
      card('sv01-3', null, { lang: 'ja' })
    );

  it('schreibt eine Excel-taugliche Liste mit allen Preisen und Links, nach Wert sortiert', () => {
    const csv = sortStackCsv(stack(), 1);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv.slice(1).split('\r\n')).toEqual([
      'Name;Cardmarket-Link;Set;Set-Kürzel;Nummer;Sprache;Reverse Holo;Zustand;Anzahl;Stückpreis (EUR);Summe (EUR);Einstufung;Preisart;Eigener Preis (EUR);ab (EUR);Trend (EUR);Ø 30 Tage (EUR);Hinweis;Cardmarket-ID;Karten-ID',
      '"=HYPERLINK(""https://www.cardmarket.com/de/Pokemon/Products?idProduct=812345&sellerCountry=7&language=3&minCondition=5&isReverseHolo=Y"";""Pikachu; """"ex"""""")";https://www.cardmarket.com/de/Pokemon/Products?idProduct=812345&sellerCountry=7&language=3&minCondition=5&isReverseHolo=Y;Karmesin & Purpur;sv01;2;DE;ja;LP;1;2,25;2,25;lohnt sich;Ø 30 Tage;;0,10;4,00;2,25;Preis unsicher;812345;sv01-2',
      '"=HYPERLINK(""https://www.cardmarket.com/de/Pokemon/Products/Search?searchString=Karte%20sv01-1"";""Karte sv01-1"")";https://www.cardmarket.com/de/Pokemon/Products/Search?searchString=Karte%20sv01-1;Karmesin & Purpur;sv01;1;DE;nein;;3;0,02;0,06;Bulk;Ø 30 Tage;;0,02;0,04;0,02;;;sv01-1',
      '"=HYPERLINK(""https://www.cardmarket.com/de/Pokemon/Products/Search?searchString=Karte%20sv01-3"";""Karte sv01-3"")";https://www.cardmarket.com/de/Pokemon/Products/Search?searchString=Karte%20sv01-3;Karmesin & Purpur;sv01;3;JP;nein;;1;;;ohne Preis;;;;;;;;sv01-3',
      '',
    ]);
  });

  it('nimmt für den Link die eingestellten Cardmarket-Filter', () => {
    const csv = sortStackCsv(stack(), 1, 'avg30', { ...DEFAULT_CATALOG_SETTINGS, sellerCountry: 'all' });
    expect(csv).toContain(';https://www.cardmarket.com/de/Pokemon/Products?idProduct=812345&language=3&minCondition=5&isReverseHolo=Y;');
  });

  it('trägt einen eigenen Preis in seine Spalte ein', () => {
    const s = setOwnPrice(stack(), 'de:sv01-1:normal', 1.5);
    expect(sortStackCsv(s, 1)).toContain(';3;1,50;4,50;lohnt sich;eigener Preis;1,50;0,02;0,04;0,02;;;sv01-1\r\n');
  });
});
