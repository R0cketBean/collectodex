import { describe, expect, it } from 'vitest';
import type { Category, CollectionItem } from '../types/models';
import { buildRows, duplicateRows, groupRows, rowsOfView, searchRows, sortRows } from './collectionRows';

const cat = (id: string, card: boolean) =>
  ({ id, name: id === 'singles' ? 'Einzelkarten' : 'Sealed', order: 0, attributes: card ? [{ id: 'expansion' }] : [{ id: 'category' }] }) as unknown as Category;
const item = (id: string, categoryId: string, values: Record<string, unknown>, extra: Partial<CollectionItem> = {}) =>
  ({ id, categoryId, values: { quantity: 1, purchasePrice: 1, currentValue: 1, ...values }, createdAt: new Date('2026-01-01'), updatedAt: new Date(), ...extra }) as CollectionItem;
const calc = (i: CollectionItem) => ({ totalValue: i.values.quantity * i.values.currentValue, totalCost: i.values.quantity * i.values.purchasePrice });
const ref = (cardId: string, variant?: 'reverse') => ({ catalog: { cardId, setId: 'sv01', variant } });

const items = [
  item('a', 'singles', { name: 'Glurak', expansion: '151', currentValue: 10, addedDate: '2026-03-01', language: 'deutsch' }, ref('x-6')),
  item('b', 'singles', { name: 'Glurak', expansion: '151', currentValue: 9 }, ref('x-6')),
  item('c', 'singles', { name: 'Glurak (Reverse Holo)', expansion: '151', currentValue: 8 }, ref('x-6', 'reverse')),
  item('d', 'singles', { name: 'Tannza', expansion: 'Karmesin & Purpur', quantity: 3 }),
  item('e', 'sealed', { name: 'Display', category: 'Display', quantity: 2, currentValue: 100 }),
  item('f', 'weg', { name: 'Ohne Kategorie' }),
];
const rows = buildRows(items, [cat('singles', true), cat('sealed', false)], calc);
const ids = (list: typeof rows) => list.map((r) => r.item.id);

describe('Sammlungszeilen', () => {
  it('berechnet Wert und Gewinn und übergeht Einträge ohne Kategorie', () => {
    expect(ids(rows)).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(rows[4]).toMatchObject({ value: 200, profit: 198, group: 'Display' });
  });

  it('findet Doppelte in einem Eintrag und über mehrere hinweg, aber nicht andere Fassungen oder Sealed', () => {
    expect(ids(duplicateRows(rows))).toEqual(['a', 'b', 'd']);
    expect(ids(rowsOfView(rows, 'sealed'))).toEqual(['e']);
    // Gegradet und lose sind keine Doppelten.
    const mixed = buildRows([items[0], { ...items[1], categoryId: 'graded' }], [cat('singles', true), cat('graded', true)], calc);
    expect(duplicateRows(mixed)).toEqual([]);
  });

  it('sucht mit mehreren Wörtern über alle Textfelder', () => {
    expect(ids(searchRows(rows, 'glurak deutsch'))).toEqual(['a']);
    expect(ids(searchRows(rows, '  '))).toHaveLength(5);
  });

  it('sortiert nach Wert, Name und Datum und gruppiert nach Set', () => {
    expect(ids(sortRows(rows, 'wert'))).toEqual(['e', 'a', 'b', 'c', 'd']);
    expect(ids(sortRows(rows, 'datum'))[0]).toBe('a');
    const groups = groupRows(sortRows(rows, 'set'));
    expect(groups.map((g) => [g.group, g.rows.length, g.value])).toEqual([
      ['151', 3, 27],
      ['Display', 1, 200],
      ['Karmesin & Purpur', 1, 3],
    ]);
  });
});
