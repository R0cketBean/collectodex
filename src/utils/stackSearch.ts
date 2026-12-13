// Suche in den Stapeln des Kartenscanners. Jedes Wort muss passen: auf Name,
// Set, Set-Kennung, Sprache („JP“) oder „RH“; eine Zahl auch auf die Kartennummer.

import { localIdMatches } from './cardScan';
import type { StackEntry } from './scanStack';

const LANG = { de: 'de deutsch', en: 'en englisch', ja: 'jp ja japanisch' } as const;

/** Klein, ohne Akzente: „legendare“ findet „Legendäre“, „pokemon“ findet „Pokémon“. */
const fold = (text: string) => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();

const entryMatches = (e: StackEntry, word: string): boolean => {
  // „88“, „088“ und „088/124“ meinen dieselbe Nummer.
  const number = word.replace(/\/.*$/, '');
  if (number && localIdMatches(e.localId, number)) return true;
  // Kurze Kürzel nur als ganzes Wort, sonst fände „de“ halbe Namen.
  const tags = `${LANG[e.lang]}${e.variant === 'reverse' ? ' rh reverse holo' : ''}`.split(' ');
  if (tags.includes(word) || fold(e.setId) === word) return true;
  return fold(`${e.name} ${e.setName}`).includes(word);
};

export const searchStack = (stack: StackEntry[], query: string): StackEntry[] => {
  const words = fold(query).split(/\s+/).filter(Boolean);
  return words.length === 0 ? stack : stack.filter((e) => words.every((w) => entryMatches(e, w)));
};
