import { describe, expect, it } from 'vitest';
import type { SortCsvRow } from '../utils/sortStackImport';
import type { CatalogSource } from './cardScan';
import { matchSortRows } from './sortStackImport';
import type { SetDetail } from './tcgdex';

const set = (id: string, name: string, cards: Array<[string, string]>): SetDetail => ({
  id,
  name,
  cardCount: { total: cards.length, official: cards.length },
  serie: { id: 's', name: 's' },
  cards: cards.map(([localId, n]) => ({ id: `${id}-${localId}`, localId, name: n })),
});
const SETS = [
  set('sv01', 'Karmesin & Purpur', [['001', 'Tannza'], ['088', 'Raupy']]),
  set('a1', 'Doppelt', [['1', 'Glumanda']]),
  set('a2', 'Doppelt', [['1', 'Schiggy']]),
];
const source = (broken = false): CatalogSource => ({
  setsByCode: async () => [],
  allSets: async () => SETS,
  set: async (id) => {
    if (broken) throw new Error('offline');
    return SETS.find((s) => s.id === id) as SetDetail;
  },
  cardsByName: async () => [],
});
const row = (extra: Partial<SortCsvRow>): SortCsvRow => ({
  line: 2,
  name: 'Raupy',
  setName: 'Karmesin & Purpur',
  localId: '088',
  lang: 'de',
  variant: 'normal',
  quantity: 1,
  ...extra,
});
const match = (...rows: SortCsvRow[]) => matchSortRows(rows, () => source());

describe('matchSortRows', () => {
  it('findet die Karte über Set und Nummer, auch ohne führende Nullen', async () => {
    const { entries, problems } = await match(row({ localId: '88', quantity: 3, ownPrice: 2 }));
    expect(problems).toEqual([]);
    expect(entries).toEqual([expect.objectContaining({ cardId: 'sv01-088', setId: 'sv01', localId: '088', quantity: 3, ownPrice: 2 })]);
  });

  it('findet japanische Sets über den englischen Namen, auch wenn Excel die Schrift zerstört hat', async () => {
    const jp = set('M3', 'ムニキスゼロ', [['049', 'ゲンガー']]);
    const jpSource = () => ({ ...source(), allSets: async () => [jp], set: async () => jp });
    const rows = [row({ lang: 'ja', setName: 'Nihil Zero', localId: '49', name: '????' }), row({ lang: 'ja', setName: 'ムニキスゼロ', localId: '049', name: 'ゲンガー' })];
    const { entries, problems } = await matchSortRows(rows, jpSource);
    expect(problems).toEqual([]);
    expect(entries.map((e) => e.cardId)).toEqual(['M3-049', 'M3-049']);
  });

  it('nimmt die Karten-ID, auch wenn der Set-Name geändert wurde', async () => {
    const { entries } = await match(row({ cardId: 'sv01-001', setName: 'KP', localId: 'x', name: 'Tannza' }));
    expect(entries[0].cardId).toBe('sv01-001');
  });

  it('unterscheidet gleichnamige Sets am Kartennamen', async () => {
    const { entries } = await match(row({ setName: 'Doppelt', localId: '1', name: 'Schiggy' }));
    expect(entries[0].cardId).toBe('a2-1');
  });

  it('übernimmt nichts Falsches, sondern nennt den Grund', async () => {
    const { entries, problems } = await match(
      row({ line: 2, setName: 'Gibt es nicht' }),
      row({ line: 3, localId: '999' }),
      row({ line: 4, name: 'Mewtu' }),
      row({ line: 5, setName: 'Doppelt', localId: '1', name: '' })
    );
    expect(entries).toEqual([]);
    expect(problems.map((p) => p.reason)).toEqual([
      'Set nicht gefunden',
      'Nummer im Set nicht gefunden',
      'Name passt nicht zur Nummer (dort: Raupy)',
      'nicht eindeutig',
    ]);
  });

  it('bricht ab, wenn der Katalog nicht erreichbar ist', async () => {
    await expect(matchSortRows([row({})], () => source(true))).rejects.toThrow('offline');
  });
});
