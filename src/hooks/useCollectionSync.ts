// Einspielen einer Sicherung (#172): zusammenführen oder ersetzen. Der Stand
// davor bleibt gespeichert, bis er zurückgeholt oder vom nächsten Import
// abgelöst wird.

import { useCallback, useEffect, useState } from 'react';
import { useCollectionActions } from '../context/CollectionContext';
import * as StorageService from '../services/StorageService';
import type { Category, CollectionItem } from '../types/models';
import type { BackupPayload } from '../utils/backup';
import type { OwnedMap } from '../utils/catalogOwnership';
import { adoptImages, externalizeItemImages } from '../utils/imageStorage';
import {
  appendStack,
  mergeCollections,
  reviveForReplace,
  suggestStack,
  withSeen,
  withStackTaken,
  type MergeResult,
  type MergeSide,
  type StackChoice,
} from '../utils/mergeCollection';
import type { StackEntry } from '../utils/scanStack';
import type { SyncState } from '../utils/syncState';
import type { Wish } from '../utils/wishlist';
import { loadBackupExtras, restoreBackupExtras } from './backupExtras';
import { loadSyncState, updateSyncState } from './syncStore';
import { replaceCatalogOwned } from './useCatalogOwned';
import { COLLECT_STACK_KEY, saveStack, SORT_STACK_KEY } from './useScanStack';
import { replaceWishlist } from './useWishlist';

export interface IncomingBackup {
  data: BackupPayload;
  exportedAt: string | null;
}

export interface StackPlan {
  id: 'sortStack' | 'scanStack';
  name: string;
  local: StackEntry[];
  remote: StackEntry[];
  suggested: StackChoice;
}

export interface MergePlan {
  incoming: IncomingBackup;
  result: MergeResult;
  stacks: StackPlan[];
}

export type StackChoices = Partial<Record<StackPlan['id'], StackChoice>>;

export interface ApplyResult {
  /** Bilder, die weder in der Datei noch auf diesem Gerät liegen. */
  missingImages: number;
  /** `false`, wenn ein Stapel nicht in den Speicher passte. */
  stacksSaved: boolean;
}

/** Vollständiger Stand vor einem Import; Bilder bleiben als Verweise. */
interface Snapshot {
  savedAt: string;
  categories: Category[];
  items: CollectionItem[];
  wishlist: Wish[];
  catalogOwned: OwnedMap;
  scanStack: StackEntry[];
  sortStack: StackEntry[];
  sync: SyncState;
}

const STACK_KEYS = { scanStack: COLLECT_STACK_KEY, sortStack: SORT_STACK_KEY } as const;
const STACK_NAMES = { scanStack: 'Sammel-Stapel', sortStack: 'Sichten-Stapel' } as const;
const STACK_IDS = ['sortStack', 'scanStack'] as const;

export const useCollectionSync = () => {
  const { exportData, importData } = useCollectionActions();
  const [undoAt, setUndoAt] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void StorageService.getData<Snapshot>(StorageService.STORAGE_KEYS.BEFORE_MERGE).then((s) => {
      if (active) setUndoAt(s?.savedAt ?? null);
    });
    return () => {
      active = false;
    };
  }, []);

  const currentState = useCallback(async () => {
    const { catalogOwned = {}, wishlist = [], scanStack = [], sortStack = [] } = await loadBackupExtras();
    return { ...exportData(), catalogOwned, wishlist, scanStack, sortStack, sync: await loadSyncState() };
  }, [exportData]);

  /** Muss gelingen, bevor etwas geändert wird: Ein Fehler bricht den Import ab. */
  const saveSnapshot = useCallback(async () => {
    const snapshot: Snapshot = { savedAt: new Date().toISOString(), ...(await currentState()) };
    await StorageService.setData(StorageService.STORAGE_KEYS.BEFORE_MERGE, snapshot);
    setUndoAt(snapshot.savedAt);
  }, [currentState]);

  const plan = useCallback(
    async (incoming: IncomingBackup): Promise<MergePlan> => {
      const local = await currentState();
      const { data } = incoming;
      const remote: MergeSide = { ...data, wishlist: data.wishlist ?? [], catalogOwned: data.catalogOwned ?? {} };
      const stacks = STACK_IDS.flatMap((id): StackPlan[] => {
        const theirs = data[id] ?? [];
        const suggested = suggestStack(local[id], theirs, local.sync.stacks);
        return suggested ? [{ id, name: STACK_NAMES[id], local: local[id], remote: theirs, suggested }] : [];
      });
      return { incoming, result: mergeCollections(local, remote), stacks };
    },
    [currentState]
  );

  const merge = useCallback(
    async ({ incoming, result, stacks }: MergePlan, choices: StackChoices): Promise<ApplyResult> => {
      const takesStack = stacks.some((s) => (choices[s.id] ?? s.suggested) !== 'keep');
      const { items, missing } = await adoptImages(result.items, result.takenItemIds, exportData().items);
      // Ändert sich nichts, bleibt der gemerkte Stand vom vorigen Import erhalten.
      if (result.changed || takesStack) await saveSnapshot();
      if (result.changed) {
        importData({ categories: result.categories, items });
        replaceWishlist(result.wishlist);
        replaceCatalogOwned(result.catalogOwned);
      }
      let stacksSaved = true;
      const takenStacks: StackEntry[][] = [];
      for (const { id, local, remote, suggested } of stacks) {
        const choice = choices[id] ?? suggested;
        if (choice === 'keep') continue;
        if (saveStack(STACK_KEYS[id], choice === 'append' ? appendStack(local, remote) : remote)) takenStacks.push(remote);
        else stacksSaved = false;
      }
      await updateSyncState((sync) =>
        takenStacks.reduce(
          withStackTaken,
          withSeen({ ...sync, deleted: result.deleted, ownedAt: result.ownedAt }, incoming.data.sync, incoming.exportedAt)
        )
      );
      return { missingImages: missing, stacksSaved };
    },
    [exportData, importData, saveSnapshot]
  );

  /** Ersetzt die Sammlung. Was die Sicherung nicht kennt (ältere Version, leerer Stapel), bleibt. */
  const replace = useCallback(
    async ({ data, exportedAt }: IncomingBackup): Promise<ApplyResult> => {
      const images = await externalizeItemImages(data.items);
      await saveSnapshot();
      const next = reviveForReplace(await loadSyncState(), {
        categories: data.categories,
        items: images,
        wishlist: data.wishlist ?? [],
        catalogOwned: data.catalogOwned ?? {},
        sync: data.sync,
      });
      importData({ categories: next.categories, items: next.items });
      const stacksSaved = restoreBackupExtras({ ...data, ...(data.wishlist ? { wishlist: next.wishlist } : {}) });
      const taken = [data.sortStack, data.scanStack].filter((s): s is StackEntry[] => Boolean(s?.length));
      await updateSyncState(() => taken.reduce(withStackTaken, withSeen(next.sync, data.sync, exportedAt)));
      return { missingImages: 0, stacksSaved };
    },
    [importData, saveSnapshot]
  );

  /** Holt den Stand vor dem letzten Import zurück; `false`, wenn es keinen gibt. */
  const undo = useCallback(async (): Promise<boolean> => {
    const before = await StorageService.getData<Snapshot>(StorageService.STORAGE_KEYS.BEFORE_MERGE);
    if (!before) return false;
    importData({ categories: before.categories, items: before.items });
    replaceWishlist(before.wishlist);
    replaceCatalogOwned(before.catalogOwned);
    for (const id of STACK_IDS) saveStack(STACK_KEYS[id], before[id]);
    await updateSyncState(() => before.sync);
    await StorageService.setData(StorageService.STORAGE_KEYS.BEFORE_MERGE, null);
    setUndoAt(null);
    return true;
  }, [importData]);

  return { plan, merge, replace, undo, undoAt };
};
