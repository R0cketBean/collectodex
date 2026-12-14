// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fixes from '../data/cardmarketFixes.json';
import { cardmarketProductUrl, fetchCard, summarizePricing, type CardDetail } from '../services/tcgdex';
import { fixCardmarket } from './cardmarketFixes';
import { addToStack, type StackPrice } from './scanStack';
import { isPriceUnclear, sortVerdict } from './sortStack';

// Ponita 72 aus „Arceus“: TCGdex nennt Produkt und Preis der Shiny-Ponita SH11.
const ponita = (id = 'pl4-72', idProduct = 278869): CardDetail => ({
  id,
  localId: id.split('-')[1],
  name: 'Ponita',
  set: { id: 'pl4', name: 'Arceus' },
  variants: { normal: true, reverse: true },
  pricing: { cardmarket: { idProduct, low: 19.99, avg30: 113.48, trend: 147.78, 'trend-holo': 19.58 } },
});

describe('fixCardmarket', () => {
  it('entfernt den Preis des falschen Produkts und verlinkt das richtige', () => {
    const p = summarizePricing(fixCardmarket(ponita()));
    expect(p).toMatchObject({ low: null, avg30: null, trend: null, reverseTrend: null, idProduct: 278944, unclear: true });
    expect(cardmarketProductUrl(p.idProduct, 'Ponita')).toContain('idProduct=278944');
  });

  it('lässt die Karte, der das Produkt wirklich gehört, und andere unverändert', () => {
    for (const card of [ponita('pl4-SH11'), ponita('pl4-71', 278943)]) expect(fixCardmarket(card)).toBe(card);
  });

  it('greift nicht mehr ein, sobald TCGdex die Nummer berichtigt', () => {
    const card = ponita('pl4-72', 278944);
    expect(fixCardmarket(card)).toBe(card);
    expect(summarizePricing(card).unclear).toBeUndefined();
  });

  it('ohne bekannte richtige Nummer bleibt die Namenssuche', () => {
    const [id, [wrong]] = Object.entries(fixes as unknown as Record<string, [number, number]>).find(([, f]) => f[1] === 0)!;
    const p = summarizePricing(fixCardmarket(ponita(id, wrong)));
    expect(p).toMatchObject({ idProduct: null, unclear: true });
    expect(cardmarketProductUrl(p.idProduct, 'Ponita')).toContain('searchString=Ponita');
  });
});

describe('Liste', () => {
  const pairs = Object.values(fixes as unknown as Record<string, [number, number]>);
  it('nennt nie dieselbe Nummer als falsch und richtig und vergibt jede richtige nur einmal', () => {
    expect(pairs.length).toBeGreaterThan(500);
    expect(pairs.filter(([wrong, right]) => wrong === right)).toEqual([]);
    const right = pairs.map(([, r]) => r).filter(Boolean);
    expect(new Set(right).size).toBe(right.length);
  });
});

describe('fetchCard', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.unstubAllGlobals());

  it('berichtigt frisch geladene und zwischengespeicherte Karten, japanische nicht', async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify(ponita())));
    vi.stubGlobal('fetch', fetch);
    for (let i = 0; i < 2; i++) expect((await fetchCard('pl4-72')).pricing?.cardmarket).toEqual({ idProduct: 278944 });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect((await fetchCard('pl4-72', undefined, 'ja')).pricing?.cardmarket?.low).toBe(19.99);
  });
});

it('Sichten stuft eine verwechselte Karte nicht ein, bis ein eigener Preis da ist', () => {
  const price: StackPrice = { trend: null, low: null, avg30: null, reverseTrend: null, reverseLow: null, idProduct: 278944, unclear: true };
  const [entry] = addToStack([], { cardId: 'pl4-72', setId: 'pl4', setName: 'Arceus', localId: '72', name: 'Ponita', lang: 'de', variant: 'normal', price });
  expect([sortVerdict(entry, 1), isPriceUnclear(entry)]).toEqual(['unpriced', true]);
  const own = { ...entry, ownPrice: 0.02 };
  expect([sortVerdict(own, 1), isPriceUnclear(own)]).toEqual(['bulk', false]);
});
