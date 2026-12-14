// Berichtigt Karten, denen TCGdex ein falsches Cardmarket-Produkt zuordnet, etwa
// Ponita 72 aus „Arceus“ das der seltenen Shiny-Ponita SH11. Die Liste erzeugt
// scripts/build-cardmarket-fixes.mjs aus der Produktliste von Cardmarket.

import fixes from '../data/cardmarketFixes.json';
import type { CardDetail } from '../services/tcgdex';

/** Je Karte: [falsche Nummer, richtige Nummer]; 0 = richtige unbekannt. */
const FIXES = fixes as unknown as Record<string, [number, number]>;

/**
 * Preise des falschen Produkts entfallen, der Link führt zum richtigen (oder zur
 * Namenssuche). Greift nur, solange TCGdex noch die falsche Nummer liefert.
 */
export const fixCardmarket = (card: CardDetail): CardDetail => {
  const fix = Object.prototype.hasOwnProperty.call(FIXES, card.id) ? FIXES[card.id] : undefined;
  if (!fix || card.pricing?.cardmarket?.idProduct !== fix[0]) return card;
  return { ...card, pricing: { cardmarket: fix[1] ? { idProduct: fix[1] } : null }, priceUnclear: true };
};
