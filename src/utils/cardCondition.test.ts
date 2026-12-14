import { describe, expect, it } from 'vitest';
import { addToStack, countCard, parseStack, setCondition, setOwnPrice, type NewStackEntry, type StackEntry } from './scanStack';

const card: NewStackEntry = { cardId: 'sv01-001', setId: 'sv01', setName: 'Karmesin & Purpur', localId: '001', name: 'Pineco', lang: 'de', variant: 'normal' };
const KEY = 'de:sv01-001:normal';
const build = (quantity: number) => addToStack([], { ...card, quantity });
const brief = (s: StackEntry[]) => s.map((e) => [e.key, e.quantity, e.ownPrice]);

describe('setCondition', () => {
  it('verschiebt beim Scannen nur ein Exemplar in eine eigene Zeile', () => {
    const s = setCondition(setOwnPrice(build(3), KEY, 1), KEY, 'lp', true);
    expect(brief(s)).toEqual([[`${KEY}:lp`, 1, undefined], [KEY, 2, 1]]);
    expect(countCard(s, card)).toBe(3);
  });

  it('gilt in der Stapelzeile für alle Exemplare; ein vorher eingetragener Preis bleibt', () => {
    expect(brief(setCondition(setOwnPrice(build(3), KEY, 0.2), KEY, 'lp'))).toEqual([[`${KEY}:lp`, 3, 0.2]]);
  });

  it('legt gleiche Zustände zusammen und behält deren Preis', () => {
    let s = setOwnPrice(setCondition(build(2), KEY, 'lp', true), `${KEY}:lp`, 0.2);
    s = setCondition(s, KEY, 'lp', true);
    expect(brief(s)).toEqual([[`${KEY}:lp`, 2, 0.2]]);
  });

  it('nimmt beim Wechsel zwischen Zuständen den alten Preis nicht mit', () => {
    const lp = setOwnPrice(setCondition(build(1), KEY, 'lp'), `${KEY}:lp`, 0.2);
    expect(brief(setCondition(lp, `${KEY}:lp`, 'po'))).toEqual([[`${KEY}:po`, 1, undefined]]);
    expect(brief(setCondition(lp, `${KEY}:lp`, undefined))).toEqual([[KEY, 1, undefined]]);
  });

  it('übersteht Speichern und Laden; ein neuer Scan beginnt wieder ohne Zustand', () => {
    const s = parseStack(JSON.parse(JSON.stringify(setCondition(build(1), KEY, 'mt'))));
    expect(brief(s)).toEqual([[`${KEY}:mt`, 1, undefined]]);
    expect(brief(addToStack(s, card))).toEqual([[KEY, 1, undefined], [`${KEY}:mt`, 1, undefined]]);
    expect(parseStack([{ ...s[0], condition: 'kaputt' }])[0].key).toBe(KEY);
  });
});
