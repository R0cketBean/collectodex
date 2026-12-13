// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { validateBackup, wrapBackup } from '../utils/backup';
import { addToStack, type NewStackEntry } from '../utils/scanStack';
import { loadBackupExtras, restoreBackupExtras } from './backupExtras';
import { COLLECT_STACK_KEY, loadStack, saveStack, SORT_STACK_KEY } from './useScanStack';

const card = (cardId: string, extra: Partial<NewStackEntry> = {}): NewStackEntry => ({
  cardId, setId: 'sv04', setName: 'Paradoxrift', localId: '040', name: cardId, lang: 'de', variant: 'normal', ...extra,
});
const sorted = addToStack(
  addToStack([], card('palkia', { variant: 'reverse', quantity: 3, ownPrice: 1.5, photo: 'data:image/jpeg;base64,AA' })),
  card('glurak', { lang: 'ja' })
);
const collected = addToStack([], card('pikachu', { quantity: 2 }));

/** Sichern und wieder einlesen, wie über eine Datei. */
const roundTrip = async () => {
  const json = JSON.stringify(wrapBackup({ categories: [], items: [], ...(await loadBackupExtras()) }));
  const result = validateBackup(JSON.parse(json));
  if (!result.ok) throw new Error(result.error);
  return result.data;
};

describe('Stapel im Backup', () => {
  beforeEach(() => localStorage.clear());

  it('stellt beide Stapel mit Anzahl, Fassung, eigenem Preis und Foto wieder her', async () => {
    saveStack(SORT_STACK_KEY, sorted);
    saveStack(COLLECT_STACK_KEY, collected);
    const data = await roundTrip();
    localStorage.clear();
    expect(restoreBackupExtras(data)).toBe(true);
    expect(loadStack(SORT_STACK_KEY)).toEqual(sorted);
    expect(loadStack(COLLECT_STACK_KEY)).toEqual(collected);
  });

  it('lässt vorhandene Stapel stehen, wenn die Sicherung keine oder leere enthält', async () => {
    const empty = await roundTrip();
    saveStack(SORT_STACK_KEY, sorted);
    restoreBackupExtras(empty);
    restoreBackupExtras({});
    expect(loadStack(SORT_STACK_KEY)).toEqual(sorted);
  });

  it('überspringt kaputte Stapel-Einträge der Sicherung', () => {
    const result = validateBackup({ categories: [], items: [], sortStack: [null, { cardId: 'x' }, ...sorted], scanStack: 'kaputt' });
    expect(result.ok && result.data.sortStack).toEqual(sorted);
    expect(result.ok && result.data.scanStack).toBeUndefined();
  });

  it('meldet, wenn der Speicher den Stapel nicht annimmt', () => {
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('voll', 'QuotaExceededError');
    });
    expect(restoreBackupExtras({ sortStack: sorted })).toBe(false);
    full.mockRestore();
  });
});
