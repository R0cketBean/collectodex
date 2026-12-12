// Japanische Karten ohne eigenes Bild bei TCGdex: englische Karte mit demselben
// Motiv (erzeugt und geprüft mit scripts/build-jp-artwork.mjs). Der Text auf dem
// Bild ist dann englisch – Anzeigen kennzeichnen das mit „EN“.

import table from '../data/jpArtwork.json';

const ARTWORKS: Record<string, Record<string, string> | undefined> = table;

/** TCGdex-Bildadresse (ohne Qualität) der englischen Karte; undefined, wenn keine bekannt ist. */
export const englishTwinImage = (setId: string, localId: string): string | undefined => {
  const asset = ARTWORKS[setId]?.[localId];
  return asset ? `https://assets.tcgdex.net/en/${asset}` : undefined;
};
