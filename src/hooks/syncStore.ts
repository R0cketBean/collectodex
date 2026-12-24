// Speicher für die Abgleichdaten (#172), nach dem Muster von useWishlist. Ohne
// React: Keine Ansicht zeigt sie laufend an.

import { v4 as uuidv4 } from 'uuid';
import * as StorageService from '../services/StorageService';
import { coerceSyncState, emptySyncState, type DeletedKind, type SyncState } from '../utils/syncState';

let state: SyncState | null = null;
let loading: Promise<SyncState> | null = null;

const persist = () =>
  void StorageService.setData(StorageService.STORAGE_KEYS.SYNC, state).catch(() => undefined);

export const loadSyncState = (): Promise<SyncState> =>
  (loading ??= StorageService.getData<unknown>(StorageService.STORAGE_KEYS.SYNC).then((stored) => {
    if (state) return state;
    const known = coerceSyncState(stored);
    state = known ?? emptySyncState(uuidv4());
    if (!known) persist();
    return state;
  })).then(() => state as SyncState);

/** Ändert den Stand, sobald er geladen ist. */
export const updateSyncState = async (change: (s: SyncState) => SyncState): Promise<void> => {
  state = change(await loadSyncState());
  persist();
};

/** Merkt Löschungen mit Zeitpunkt, damit ein Abgleich sie weitergeben kann. */
export const markDeleted = (kind: DeletedKind, ids: string[], now = new Date()): Promise<void> => {
  if (ids.length === 0) return Promise.resolve();
  const at = now.toISOString();
  return updateSyncState((s) => ({
    ...s,
    deleted: { ...s.deleted, [kind]: { ...s.deleted[kind], ...Object.fromEntries(ids.map((id) => [id, at])) } },
  }));
};

export const markOwnedChanged = (key: string, now = new Date()): Promise<void> =>
  updateSyncState((s) => ({ ...s, ownedAt: { ...s.ownedAt, [key]: now.toISOString() } }));
