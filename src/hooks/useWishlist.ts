// Wunschliste (#139): app-weiter Speicher nach dem Muster von useCatalogOwned.

import { useSyncExternalStore } from 'react';
import * as StorageService from '../services/StorageService';
import { coerceWishlist, wishKey, type Wish } from '../utils/wishlist';
import { markDeleted } from './syncStore';

let state: Wish[] = [];
let loading: Promise<void> | null = null;
let loaded = false;
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((l) => l());

const persist = () =>
  void StorageService.setData(StorageService.STORAGE_KEYS.WISHLIST, state).catch(() => undefined);

const load = (): Promise<void> =>
  (loading ??= StorageService.getData<unknown>(StorageService.STORAGE_KEYS.WISHLIST).then((stored) => {
    // Eine Wiederherstellung kann schneller gewesen sein.
    if (loaded) return;
    state = coerceWishlist(stored);
    loaded = true;
    emit();
  }));

const subscribe = (listener: () => void) => {
  void load();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const getWishlist = (): Wish[] => state;

/** Geladener Stand, z. B. für das Backup. */
export const loadWishlist = async (): Promise<Wish[]> => {
  await load();
  return state;
};

/** Ersetzt die ganze Liste (Wiederherstellung aus einem Backup). */
export const replaceWishlist = (next: unknown) => {
  state = coerceWishlist(next);
  loaded = true;
  persist();
  emit();
};

/**
 * Ändert die Liste. Vor dem Laden wird gewartet, damit eine frühe Änderung
 * die gespeicherte Liste nicht überschreibt.
 */
export const updateWishlist = (change: (list: Wish[]) => Wish[]) => {
  const apply = () => {
    const next = change(state);
    if (next === state) return;
    const kept = new Set(next.map(wishKey));
    void markDeleted('wishes', state.map(wishKey).filter((key) => !kept.has(key)));
    state = next;
    persist();
    emit();
  };
  if (loaded) apply();
  else void load().then(apply);
};

export const useWishlist = (): Wish[] => useSyncExternalStore(subscribe, getWishlist);
