// Besitzmarkierungen des Kartenkatalogs: ein kleiner, app-weiter Speicher
// außerhalb des CollectionContext, damit das Abhaken einer Karte nicht die
// (große) Item-Liste neu schreibt.

import { useSyncExternalStore } from 'react';
import * as StorageService from '../services/StorageService';
import { coerceOwnedMap, toggleOwned, type OwnedMap } from '../utils/catalogOwnership';
import { ownedKey } from '../utils/syncState';
import { markOwnedChanged } from './syncStore';
import type { CatalogVariant } from '../types/models';

let state: OwnedMap = {};
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((l) => l());

const load = (): Promise<void> =>
  (loading ??= StorageService.getData<unknown>(StorageService.STORAGE_KEYS.CATALOG_OWNED).then((stored) => {
    state = coerceOwnedMap(stored);
    emit();
  }));

const persist = () =>
  void StorageService.setData(StorageService.STORAGE_KEYS.CATALOG_OWNED, state).catch(() => undefined);

const subscribe = (listener: () => void) => {
  void load();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const getCatalogOwned = (): OwnedMap => state;

/** Geladener Stand, z. B. für das Backup (auch wenn der Katalog noch nicht offen war). */
export const loadCatalogOwned = async (): Promise<OwnedMap> => {
  await load();
  return state;
};

/** Ersetzt alle Markierungen (Wiederherstellung aus einem Backup). */
export const replaceCatalogOwned = (next: unknown) => {
  loading = Promise.resolve();
  state = coerceOwnedMap(next);
  persist();
  emit();
};

export const toggleCatalogOwned = (setId: string, cardId: string, variant: CatalogVariant) => {
  state = toggleOwned(state, setId, cardId, variant);
  void markOwnedChanged(ownedKey(setId, cardId, variant));
  persist();
  emit();
};

export const useCatalogOwned = (): OwnedMap => useSyncExternalStore(subscribe, getCatalogOwned);
