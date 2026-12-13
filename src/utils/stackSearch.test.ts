import { describe, expect, it } from 'vitest';
import { addToStack, type NewStackEntry, type StackEntry } from './scanStack';
import { searchStack } from './stackSearch';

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
const stack = [
  card('me06-094', 'Legendäre Lavaröhre', 'Delta-Herrschaft'),
  card('me03-088', 'Telepathische Psychic-Energie', 'Optimale Ordnung'),
  card('sv01-088', 'Mopex', 'Karmesin & Purpur', { variant: 'reverse' }),
  card('M3-049', 'ゲンガー', 'Nihil Zero', { lang: 'ja' }),
  card('SV2a-126', 'ブーバー', 'Pokémon Card 151', { lang: 'ja' }),
].reduce<StackEntry[]>((s, c) => addToStack(s, c), []);
const find = (query: string) => searchStack(stack, query).map((e) => e.cardId).sort();

describe('searchStack', () => {
  it('findet Teile des Namens, ohne Groß- und Kleinschreibung oder Umlaute zu verlangen', () => {
    expect(find('LAVA')).toEqual(['me06-094']);
    expect(find('legendare')).toEqual(['me06-094']);
    expect(find('ゲンガー')).toEqual(['M3-049']);
  });

  it('findet Nummern mit und ohne führende Null oder Gesamtzahl', () => {
    for (const q of ['88', '088', '088/124']) expect(find(q)).toEqual(['me03-088', 'sv01-088']);
    expect(find('8')).toEqual([]);
  });

  it('verknüpft mehrere Wörter: Set, Nummer, Sprache, Reverse Holo', () => {
    expect(find('karmesin 88')).toEqual(['sv01-088']);
    expect(find('nihil 49')).toEqual(['M3-049']);
    expect(find('jp')).toEqual(['M3-049', 'SV2a-126']);
    expect(find('rh')).toEqual(['sv01-088']);
    expect(find('pokemon 151')).toEqual(['SV2a-126']);
    expect(find('karmesin 94')).toEqual([]);
  });

  it('zeigt ohne Eingabe alles in unveränderter Reihenfolge', () => {
    expect(searchStack(stack, '  ')).toBe(stack);
  });
});
