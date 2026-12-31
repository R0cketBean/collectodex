// Karten, die in keiner Quelle ein eigenes Bild haben: stattdessen eine Karte
// mit demselben Motiv – ein Nachdruck in derselben Sprache oder die englische
// Fassung. Erzeugt und per Bildvergleich geprüft mit
// scripts/build-artwork-twins.mjs. Ist das Bild in einer anderen Sprache,
// kennzeichnen Anzeigen das mit „EN“.

import table from '../data/artworkTwins.json';
import type { CatalogLang } from '../types/models';

const TWINS: Record<string, Record<string, Record<string, string> | undefined>> = table;

export interface ArtworkTwin {
  /** Bildadresse ohne Größenangabe. */
  base: string;
  lang: CatalogLang;
}

/** Bild einer anderen Karte mit demselben Motiv; undefined, wenn keine bekannt ist. */
export const artworkTwin = (lang: CatalogLang, setId: string, localId: string): ArtworkTwin | undefined => {
  // Deutsche und englische Sets haben dieselben Kennungen und Motive.
  const path = TWINS[lang === 'ja' ? 'ja' : 'en'][setId]?.[localId];
  if (!path) return undefined;
  if (path.startsWith('https://')) return { base: path, lang: 'en' };
  return { base: `https://assets.tcgdex.net/${path}`, lang: path.startsWith('ja/') ? 'ja' : 'en' };
};
