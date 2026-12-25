import type { BackupPayload } from '../utils/backup';
import { COLLECT_STACK_KEY, loadStack, replaceStack, SORT_STACK_KEY } from './useScanStack';
import { loadCatalogOwned, replaceCatalogOwned } from './useCatalogOwned';
import { loadSyncState } from './syncStore';
import { loadWishlist, replaceWishlist } from './useWishlist';

// Was neben Kategorien und Einträgen in jede Sicherung gehört. Eine Stelle für
// Export, „Jetzt sichern“ und das tägliche Backup, damit keine etwas vergisst.

export type BackupExtras = Omit<BackupPayload, 'categories' | 'items'>;

export const loadBackupExtras = async (): Promise<BackupExtras> => ({
  catalogOwned: await loadCatalogOwned(),
  wishlist: await loadWishlist(),
  scanStack: loadStack(COLLECT_STACK_KEY),
  sortStack: loadStack(SORT_STACK_KEY),
  sync: await loadSyncState(),
});

/**
 * Spielt die Zusatzdaten einer Sicherung ein. Was sie nicht enthält (ältere
 * Sicherung, leerer Stapel), bleibt wie es ist. Liefert `false`, wenn ein
 * Stapel nicht gespeichert werden konnte.
 */
export const restoreBackupExtras = (data: BackupExtras): boolean => {
  if (data.catalogOwned) replaceCatalogOwned(data.catalogOwned);
  if (data.wishlist) replaceWishlist(data.wishlist);
  const scan = !data.scanStack?.length || replaceStack(COLLECT_STACK_KEY, data.scanStack);
  const sort = !data.sortStack?.length || replaceStack(SORT_STACK_KEY, data.sortStack);
  return scan && sort;
};
