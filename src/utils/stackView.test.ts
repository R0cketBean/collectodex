import { describe, expect, it } from 'vitest';
import { addToStack, type NewStackEntry, type StackEntry } from './scanStack';
import {
  effectiveFilter,
  filterStack,
  NO_FILTER,
  parseSort,
  sortStack,
  stackOptions,
  type SortDirection,
  type StackSortKey,
} from './stackView';

const PRICES: Record<string, number | null> = { 'sv04-010': 0.5, 'sv04-009': 0.1, 'sv01-100': null, 'M3-049': 0.18, 'sv01-002': 0.1 };
const card = (cardId: string, name: string, setName: string, extra: Partial<NewStackEntry> = {}): NewStackEntry => ({
  cardId,
  setId: cardId.split('-')[0],
  setName,
  localId: cardId.split('-')[1],
  name,
  lang: 'de',
  variant: 'normal',
  ...extra,
});
// Scan-Reihenfolge; der Stapel hat die letzte vorn.
const stack = [
  card('sv04-010', 'Zapdos', 'Paradoxrift'),
  card('sv04-009', 'Äpfelchen', 'Paradoxrift', { quantity: 4 }),
  card('sv01-100', 'Mopex', 'Karmesin & Purpur', { variant: 'reverse' }),
  card('M3-049', 'ゲンガー', 'Nihil Zero', { lang: 'ja', quantity: 9 }),
  card('sv01-002', 'Bisasam', 'Karmesin & Purpur', { lang: 'en' }),
].reduce<StackEntry[]>((s, c) => addToStack(s, c), []);
const priceOf = (e: StackEntry) => PRICES[e.cardId];
const order = (key: StackSortKey, direction: SortDirection) => sortStack(stack, { key, direction }, priceOf).map((e) => e.cardId);

describe('sortStack', () => {
  it('Preis auf und ab; ohne Preis immer am Ende, Gleichstand nach Set', () => {
    expect(order('price', 'desc')).toEqual(['sv04-010', 'M3-049', 'sv01-002', 'sv04-009', 'sv01-100']);
    expect(order('price', 'asc')).toEqual(['sv01-002', 'sv04-009', 'M3-049', 'sv04-010', 'sv01-100']);
  });

  it('Set: innerhalb des Sets immer nach Kartennummer', () => {
    expect(order('set', 'asc')).toEqual(['sv01-100', 'sv01-002', 'M3-049', 'sv04-009', 'sv04-010']);
    expect(order('set', 'desc').slice(0, 2)).toEqual(['sv04-009', 'sv04-010']);
  });

  it('Sprache, Anzahl, Name und Scan-Reihenfolge', () => {
    expect(order('language', 'asc').slice(-2)).toEqual(['sv01-002', 'M3-049']);
    expect(order('language', 'desc')[0]).toBe('M3-049');
    expect(order('quantity', 'desc').slice(0, 2)).toEqual(['M3-049', 'sv04-009']);
    expect(order('name', 'asc')[0]).toBe('sv04-009');
    expect(order('scanned', 'desc')[0]).toBe('sv01-002');
    expect(order('scanned', 'asc')[0]).toBe('sv04-010');
  });

  it('ändert den Stapel selbst nicht', () => {
    const before = stack.map((e) => e.key);
    order('price', 'asc');
    order('scanned', 'asc');
    expect(stack.map((e) => e.key)).toEqual(before);
  });
});

describe('filterStack', () => {
  const ids = (patch: Partial<typeof NO_FILTER>) => filterStack(stack, { ...NO_FILTER, ...patch }).map((e) => e.cardId).sort();

  it('filtert nach Sprache, Set und Fassung, auch zusammen mit der Suche', () => {
    expect(ids({})).toHaveLength(5);
    expect(ids({ lang: 'ja' })).toEqual(['M3-049']);
    expect(ids({ set: 'de:sv04' })).toEqual(['sv04-009', 'sv04-010']);
    expect(ids({ variant: 'reverse' })).toEqual(['sv01-100']);
    expect(ids({ set: 'de:sv04', query: 'zap' })).toEqual(['sv04-010']);
  });

  it('bietet nur an, was im Stapel liegt; Sets passend zur Sprache', () => {
    expect(stackOptions(stack).langs).toEqual(['de', 'en', 'ja']);
    expect(stackOptions(stack).sets.map((s) => s.key)).toEqual(['de:sv01', 'en:sv01', 'ja:M3', 'de:sv04']);
    expect(stackOptions(stack, 'ja').sets.map((s) => s.name)).toEqual(['Nihil Zero']);
  });

  it('hebt Filter auf, deren Karten nicht mehr im Stapel liegen', () => {
    const rest = stack.filter((e) => e.lang === 'de');
    expect(effectiveFilter(rest, { ...NO_FILTER, lang: 'ja', set: 'ja:M3' })).toEqual(NO_FILTER);
  });
});

describe('parseSort', () => {
  it('liest Gespeichertes und fällt bei Unbrauchbarem auf die Vorgabe zurück', () => {
    const fallback = { key: 'price', direction: 'desc' } as const;
    expect(parseSort('set:asc', fallback)).toEqual({ key: 'set', direction: 'asc' });
    for (const raw of [null, '', 'quatsch:asc', 'set:quer']) expect(parseSort(raw, fallback)).toBe(fallback);
  });
});

describe('Meta', () => {
  const shareOf = (e: StackEntry) => ({ 'sv04-010': 0.03, 'sv01-002': 0.4 } as Record<string, number>)[e.cardId] ?? null;

  it('zeigt auf Wunsch nur gespielte Karten', () => {
    const filter = effectiveFilter(stack, { ...NO_FILTER, meta: true }, shareOf);
    expect(filterStack(stack, filter, shareOf).map((e) => e.cardId).sort()).toEqual(['sv01-002', 'sv04-010']);
  });

  it('blendet ohne Meta-Daten nichts aus', () => {
    expect(effectiveFilter(stack, { ...NO_FILTER, meta: true }).meta).toBe(false);
  });

  it('sortiert nach Anteil, Karten ohne Hinweis immer am Ende', () => {
    const ids = (direction: SortDirection) => sortStack(stack, { key: 'meta', direction }, priceOf, shareOf).map((e) => e.cardId).slice(0, 2);
    expect(ids('desc')).toEqual(['sv01-002', 'sv04-010']);
    expect(ids('asc')).toEqual(['sv04-010', 'sv01-002']);
  });
});
