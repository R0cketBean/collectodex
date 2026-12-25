// Einstellungen des Abgleichs über den gemeinsamen Ordner. Eigener kleiner
// Speicher, weil auch das Zurücknehmen eines Imports den Abgleich anhalten muss.

import { useSyncExternalStore } from 'react';
import * as StorageService from '../services/StorageService';
import type { FolderSyncSettings } from '../utils/folderSync';

export interface StoredFolderSync extends FolderSyncSettings {
  /** Ist auf diesem Gerät ein Ordner eingerichtet? */
  connected: boolean;
  /** Vom Nutzer angehalten oder nach dem Zurücknehmen einer Übernahme. */
  paused: boolean;
  /** Letzter vollständiger Durchgang. */
  lastSync: string | null;
}

export const NO_FOLDER: StoredFolderSync = { connected: false, paused: false, trusted: [], lastWritten: null, lastSync: null };

export const coerceFolderSync = (raw: unknown): StoredFolderSync => {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const text = (v: unknown) => (typeof v === 'string' ? v : null);
  return {
    connected: r.connected === true,
    paused: r.paused === true,
    trusted: Array.isArray(r.trusted) ? r.trusted.filter((t): t is string => typeof t === 'string') : [],
    lastWritten: text(r.lastWritten),
    lastSync: text(r.lastSync),
  };
};

let state = NO_FOLDER;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

const load = (): Promise<void> =>
  (loading ??= StorageService.getData<unknown>(StorageService.STORAGE_KEYS.FOLDER_SYNC).then((stored) => {
    state = coerceFolderSync(stored);
    listeners.forEach((l) => l());
  }));

export const loadFolderSync = async (): Promise<StoredFolderSync> => {
  await load();
  return state;
};

export const updateFolderSync = async (change: Partial<StoredFolderSync>): Promise<void> => {
  await load();
  state = { ...state, ...change };
  listeners.forEach((l) => l());
  await StorageService.setData(StorageService.STORAGE_KEYS.FOLDER_SYNC, state);
};

/** Hält den Abgleich an; ohne eingerichteten Ordner passiert nichts. Liefert, ob er jetzt angehalten ist. */
export const pauseFolderSync = async (): Promise<boolean> => {
  if (!(await loadFolderSync()).connected) return false;
  await updateFolderSync({ paused: true });
  return true;
};

const subscribe = (listener: () => void) => {
  void load();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const useFolderSyncSettings = (): StoredFolderSync => useSyncExternalStore(subscribe, () => state);
