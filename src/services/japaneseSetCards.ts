// Kartenlisten japanischer Sets, die TCGdex ohne Karten führt.
//
// Für 17 Sets (Schwert & Schild bis „Pokémon GO“, 20 Jahre, Meisterdetektiv
// Pikachu …) liegen bei TCGdex zwar die Kartenbilder auf dem Server, die
// Kartenliste ist aber leer. Die Namen in data/japaneseSetCards.json wurden
// am 2026-12-31 per Texterkennung von diesen Bildern gelesen, gegen bekannte
// japanische Kartennamen abgeglichen und die unsicheren von Hand abgelesen.
// Die gedruckte Nummer stimmte dabei mit der Bildnummer überein.
//
// Stelle in der Liste = Kartennummer. Sobald TCGdex selbst Karten liefert,
// gehen diese vor (fetchSet, fetchCard); der Eintrag kann dann weg.

import table from '../data/japaneseSetCards.json';
import products from '../data/japaneseSetProducts.json';
import type { CardBrief } from './tcgdex';

const LISTS: Record<string, string[] | undefined> = table;
/** Cardmarket-Produkte in derselben Reihenfolge (scripts/build-jp-set-products.mjs). */
const PRODUCTS: Record<string, number[] | undefined> = products;

const toCard = (setId: string, name: string, index: number): CardBrief => {
  const localId = String(index + 1).padStart(3, '0');
  return { id: `${setId}-${localId}`, localId, name };
};

/** Kartenliste eines Sets; leer, wenn keine hinterlegt ist. */
export const japaneseSetCards = (setId: string): CardBrief[] =>
  (LISTS[setId] ?? []).map((name, i) => toCard(setId, name, i));

/** Karte zu einer Kennung wie „S6a-001“ mit ihrem Set und Cardmarket-Produkt. */
export const japaneseSetCard = (cardId: string): { setId: string; card: CardBrief; idProduct?: number } | undefined => {
  const [, setId, number] = /^(.+)-(\d{3})$/.exec(cardId) ?? [];
  const name = setId ? LISTS[setId]?.[Number(number) - 1] : undefined;
  if (!name) return undefined;
  const idProduct = PRODUCTS[setId]?.[Number(number) - 1];
  return { setId, card: toCard(setId, name, Number(number) - 1), ...(idProduct ? { idProduct } : {}) };
};

/** Alle Cardmarket-Produkte eines Sets mit hinterlegter Kartenliste. */
export const japaneseSetProducts = (setId: string): number[] => PRODUCTS[setId] ?? [];

/** Hinterlegte Karten, deren Name den Text enthält. */
export const japaneseSetCardsByName = (name: string): CardBrief[] => {
  const plain = (s: string) => s.replace(/\s+/g, '');
  const wanted = plain(name);
  return wanted ? Object.keys(LISTS).flatMap((id) => japaneseSetCards(id).filter((c) => plain(c.name).includes(wanted))) : [];
};
