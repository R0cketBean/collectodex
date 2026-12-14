// Zeilen einer Sichten-Liste im Katalog wiederfinden: über die Karten-ID
// (Export ab dieser Version) oder über Set, Nummer und Sprache. Der Name ist
// die Gegenprobe, damit keine falsche Karte im Stapel landet.

import type { CatalogLang } from '../types/models';
import { localIdMatches, nameSimilarity } from '../utils/cardScan';
import type { ImportedEntry, SortCsvProblem, SortCsvRow } from '../utils/sortStackImport';
import type { CatalogSource } from './cardScan';
import { displaySetName, localizeSet, mapLimit, type SetBrief, type SetDetail } from './tcgdex';

const NAME_MIN = 0.6;
const norm = (name: string) => displaySetName(name).normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();

/** Excel ersetzt beim Speichern ohne UTF-8 fremde Schrift durch „?“ – dann zählt der Name nicht. */
const nameFits = (read: string, catalog: string) =>
  !read || read.includes('?') || read === catalog || nameSimilarity(read, catalog) >= NAME_MIN;

/** Set-Kennung aus der Karten-ID („sv03.5-006“ → „sv03.5“). */
const setIdOf = (cardId: string) => cardId.replace(/-[^-]+$/, '');

/**
 * Wirft, wenn der Katalog nicht erreichbar ist: Dann lieber gar nicht
 * importieren, als Karten fälschlich als unbekannt zu melden.
 */
export const matchSortRows = async (
  rows: SortCsvRow[],
  sourceFor: (lang: CatalogLang) => CatalogSource
): Promise<{ entries: ImportedEntry[]; problems: SortCsvProblem[] }> => {
  const langs = [...new Set(rows.map((r) => r.lang))];
  const sets = new Map<CatalogLang, SetBrief[]>(
    // Die Set-Liste nennt japanische Sets nur japanisch; in der CSV steht der englische Name.
    await Promise.all(
      langs.map(async (lang) => [lang, (await sourceFor(lang).allSets()).map((s) => localizeSet(s, lang))] as const)
    )
  );
  const setsOf = (row: SortCsvRow): SetBrief[] => {
    const all = sets.get(row.lang) ?? [];
    const byId = row.cardId ? all.filter((s) => s.id === setIdOf(row.cardId ?? '')) : [];
    if (byId.length > 0) return byId;
    const wanted = norm(row.setName);
    return all.filter((s) => norm(s.name) === wanted || (s.originalName && norm(s.originalName) === wanted));
  };

  // Jedes Set nur einmal laden.
  const needed = new Map<string, { lang: CatalogLang; id: string }>();
  for (const row of rows) for (const s of setsOf(row)) needed.set(`${row.lang}:${s.id}`, { lang: row.lang, id: s.id });
  const details = new Map<string, SetDetail>();
  const failed: unknown[] = [];
  await mapLimit([...needed], 4, async ([key, { lang, id }]) => {
    try {
      details.set(key, await sourceFor(lang).set(id));
    } catch (error) {
      failed.push(error);
    }
  });
  if (failed.length > 0) throw failed[0];

  const entries: ImportedEntry[] = [];
  const problems: SortCsvProblem[] = [];
  for (const row of rows) {
    const candidates = setsOf(row).flatMap((s) => {
      const set = details.get(`${row.lang}:${s.id}`);
      return set ? set.cards.map((card) => ({ set, card })) : [];
    });
    const byId = row.cardId ? candidates.filter((c) => c.card.id === row.cardId) : [];
    const numbered = byId.length > 0 ? byId : candidates.filter((c) => localIdMatches(c.card.localId, row.localId));
    const hits = numbered.filter((c) => nameFits(row.name, c.card.name));
    if (hits.length !== 1) {
      problems.push({
        line: row.line,
        text: [row.name, row.setName, row.localId].filter(Boolean).join(' · '),
        quantity: row.quantity,
        reason:
          candidates.length === 0
            ? 'Set nicht gefunden'
            : numbered.length === 0
              ? 'Nummer im Set nicht gefunden'
              : hits.length === 0
                ? `Name passt nicht zur Nummer (dort: ${numbered[0].card.name})`
                : 'nicht eindeutig',
      });
      continue;
    }
    const { set, card } = hits[0];
    entries.push({
      cardId: card.id,
      setId: set.id,
      setName: set.name,
      localId: card.localId,
      name: card.name,
      image: card.image,
      lang: row.lang,
      variant: row.variant,
      ...(row.condition ? { condition: row.condition } : {}),
      quantity: row.quantity,
      ...(row.ownPrice !== undefined ? { ownPrice: row.ownPrice } : {}),
    });
  }
  return { entries, problems };
};
