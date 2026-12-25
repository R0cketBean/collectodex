import { describe, expect, it } from 'vitest';
import type { ValueSnapshot } from '../types/models';
import { historyPoints, historySince } from './valueHistory';

const day = (date: string, totalValue: number): ValueSnapshot => ({ date, totalValue, totalCost: 0, categories: {} });
const history = [day('2026-12-20', 3), day('2026-11-01', 1), day('2026-11-25', 2)];

describe('Wertverlauf', () => {
  it('sortiert und begrenzt auf den Zeitraum, der erste Tag zählt mit', () => {
    const now = new Date(2026, 11, 25);
    expect(historySince(history, undefined, now).map((s) => s.totalValue)).toEqual([1, 2, 3]);
    expect(historySince(history, 30, now).map((s) => s.totalValue)).toEqual([2, 3]);
  });
  it('liefert Punkte mit deutschem Datum', () => {
    expect(historyPoints([history[0]])).toEqual([{ name: '20.12.', wert: 3 }]);
  });
});
