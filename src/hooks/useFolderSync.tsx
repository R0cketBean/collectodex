// Steuert den Abgleich über den gemeinsamen Ordner: beim Öffnen, beim
// Zurückkehren in die App, kurz nach eigenen Änderungen und regelmäßig,
// solange sie sichtbar ist. Die Regeln selbst stehen in utils/folderSync.ts.

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { useCategoriesData, useCollectionActions, useDerived, useItemsData } from '../context/CollectionContext';
import { useFeedback } from '../context/FeedbackContext';
import type { SyncFolderInfo } from '../types/electron';
import { FolderSync, summarize, type FolderPort, type FolderSyncOutcome, type LocalState, type StackOffer } from '../utils/folderSync';
import { adoptImages, isDataUrl } from '../utils/imageStorage';
import type { StackChoice } from '../utils/mergeCollection';
import { logger } from '../utils/logger';
import { loadFolderSync, NO_FOLDER, updateFolderSync, useFolderSyncSettings, type StoredFolderSync } from './folderSyncStore';
import { updateSyncState } from './syncStore';
import { useCatalogOwned } from './useCatalogOwned';
import { takeStack, useCollectionSync } from './useCollectionSync';
import { useWishlist } from './useWishlist';

/** Wartezeit nach einer eigenen Änderung, damit eine Reihe davon nur einmal schreibt. */
const AFTER_CHANGE_MS = 5000;
const EVERY_MS = 60_000;

export type FolderSyncPhase = 'idle' | 'running' | 'error';

export interface FolderSyncApi {
  /** Kann diese App einen Ordner benutzen? Im Browser nicht. */
  supported: boolean;
  settings: StoredFolderSync;
  folder: SyncFolderInfo | null;
  phase: FolderSyncPhase;
  error: string | null;
  /** Fortschritt beim Laden von Bildern. */
  progress: { done: number; total: number } | null;
  outcome: FolderSyncOutcome | null;
  undoAt: string | null;
  connect: () => Promise<void>;
  disconnect: () => Promise<void>;
  setPaused: (paused: boolean) => Promise<void>;
  syncNow: () => Promise<void>;
  /** Stimmt der offenen Rückfrage zu. */
  approve: () => Promise<void>;
  takeStack: (offer: StackOffer, choice: StackChoice) => Promise<void>;
  undo: () => Promise<void>;
}

const none = () => Promise.resolve();
const Context = createContext<FolderSyncApi>({
  supported: false,
  settings: NO_FOLDER,
  folder: null,
  phase: 'idle',
  error: null,
  progress: null,
  outcome: null,
  undoAt: null,
  connect: none,
  disconnect: none,
  setPaused: none,
  syncNow: none,
  approve: none,
  takeStack: none,
  undo: none,
});

export const useFolderSync = () => useContext(Context);

const folderPort = (): FolderPort | null => {
  const api = window.electronAPI;
  if (!api?.syncListFiles || !api.syncReadFile || !api.syncWriteFile || !api.syncPushImages || !api.syncPullImages) return null;
  return {
    list: api.syncListFiles,
    read: api.syncReadFile,
    write: api.syncWriteFile,
    pushImages: api.syncPushImages,
    pullImages: api.syncPullImages,
  };
};

const messageOf = (error: unknown) =>
  // Electron stellt seiner Fehlermeldung den Namen der Anfrage voran.
  (error instanceof Error ? error.message : String(error)).replace(/^Error invoking remote method '[^']*': (Error: )?/, '');

export const FolderSyncProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const settings = useFolderSyncSettings();
  const { isInitialized } = useDerived();
  const items = useItemsData();
  const categories = useCategoriesData();
  const wishlist = useWishlist();
  const owned = useCatalogOwned();
  const { setItems } = useCollectionActions();
  const { notify } = useFeedback();
  const { currentState, saveSnapshot, applyMerged, undo: undoMerge, undoAt } = useCollectionSync('BEFORE_SYNC');

  const [folder, setFolder] = useState<SyncFolderInfo | null>(null);
  const [phase, setPhase] = useState<FolderSyncPhase>('idle');
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<FolderSyncApi['progress']>(null);
  const [outcome, setOutcome] = useState<FolderSyncOutcome | null>(null);

  const engine = useRef<FolderSync | null>(null);
  const running = useRef<Promise<void> | null>(null);
  const again = useRef(false);
  const asked = useRef<string | null>(null);
  const ready = isInitialized && settings.connected && !settings.paused;
  const readyRef = useRef(ready);
  readyRef.current = ready;

  const createEngine = useCallback(
    (port: FolderPort, deviceName: string) =>
      new FolderSync(port, {
        deviceName,
        read: async () => (await currentState()) as LocalState,
        snapshot: saveSnapshot,
        apply: async (compute) => {
          // Vom Lesen bis zum Übernehmen liegt kein Warten auf Dateien: Was der
          // Nutzer gerade geändert hat, ist im Stand enthalten.
          const local = (await currentState()) as LocalState;
          const { result, sync } = compute(local);
          if (result.changed) {
            const saved = applyMerged(result);
            await updateSyncState(() => sync);
            await saved;
          } else await updateSyncState((now) => ({ ...now, seen: sync.seen }));
          // Bilder, die ein Gerät ohne Bildablage direkt am Eintrag mitschickt.
          if (result.changed && result.items.some((i) => result.takenItemIds.has(i.id) && Object.values(i.images ?? {}).some(isDataUrl))) {
            const adopted = await adoptImages(result.items, result.takenItemIds, local.items, { refsChecked: true });
            const images = new Map(adopted.items.filter((i) => result.takenItemIds.has(i.id)).map((i) => [i.id, i.images]));
            setItems((prev) => prev.map((i) => (images.has(i.id) ? { ...i, images: { ...i.images, ...images.get(i.id) } } : i)));
          }
        },
      }),
    [applyMerged, currentState, saveSnapshot, setItems]
  );

  /** Ein Durchgang. Läuft schon einer, folgt danach noch einer. */
  const run = useCallback(
    (approved?: string): Promise<void> => {
      if (running.current) {
        again.current = true;
        return running.current;
      }
      const pass = async () => {
        const port = folderPort();
        if (!port || !readyRef.current) return;
        setPhase('running');
        try {
          const info = (await window.electronAPI?.syncFolderInfo?.()) ?? null;
          setFolder(info);
          if (!info) throw new Error('Der gemeinsame Ordner ist nicht mehr eingerichtet. Bitte wähle ihn neu.');
          engine.current ??= createEngine(port, info.device);
          const stored = await loadFolderSync();
          const result = await engine.current.run(stored, { approved, onProgress: (done, total) => setProgress({ done, total }) });
          if (result.cloned) {
            logger.debug('[Abgleich] Kennung doppelt vergeben, neue Kennung');
            await updateSyncState((s) => ({ ...s, device: uuidv4() }));
            await updateFolderSync({ lastWritten: null });
            engine.current = null;
            again.current = true;
            return;
          }
          setOutcome(result);
          setError(null);
          setPhase('idle');
          if (result.ask) {
            if (asked.current !== result.ask.key) {
              asked.current = result.ask.key;
              notify('Der Abgleich wartet auf deine Bestätigung.', { kind: 'info' });
            }
            return;
          }
          await updateFolderSync({ ...result.settings, lastSync: new Date().toISOString() });
          if (result.report) notify(`Abgeglichen: ${summarize(result.report)}`, { kind: 'success' });
        } catch (e) {
          logger.debug('[Abgleich] fehlgeschlagen:', e);
          setError(messageOf(e));
          setPhase('error');
        } finally {
          setProgress(null);
        }
      };
      running.current = pass().finally(() => {
        running.current = null;
        if (again.current) {
          again.current = false;
          void run();
        }
      });
      return running.current;
    },
    [createEngine, notify]
  );

  /** Von selbst nur, wenn gerade niemand in einem Dialog etwas bearbeitet. */
  const runQuietly = useCallback(() => {
    if (readyRef.current && !document.querySelector('[aria-modal="true"]')) void run();
  }, [run]);

  useEffect(() => {
    void window.electronAPI?.syncFolderInfo?.().then(setFolder, () => undefined);
  }, []);

  // Beim Start und sobald der Ordner eingerichtet ist, dann regelmäßig.
  useEffect(() => {
    if (!ready) return;
    void run();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') runQuietly();
    }, EVERY_MS);
    // Beim Zurückkehren holen, beim Verlassen Offenes noch schnell ablegen.
    window.addEventListener('focus', runQuietly);
    document.addEventListener('visibilitychange', runQuietly);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', runQuietly);
      document.removeEventListener('visibilitychange', runQuietly);
    };
  }, [ready, run, runQuietly]);

  // Nach eigenen Änderungen.
  useEffect(() => {
    if (!ready) return;
    const timer = window.setTimeout(runQuietly, AFTER_CHANGE_MS);
    return () => window.clearTimeout(timer);
  }, [ready, items, categories, wishlist, owned, runQuietly]);

  const connect = useCallback(async () => {
    try {
      const info = await window.electronAPI?.syncChooseFolder?.();
      if (!info) return;
      setFolder(info);
      engine.current = null;
      setOutcome(null);
      setError(null);
      await updateFolderSync({ ...NO_FOLDER, connected: true });
      // Beim Wechsel des Ordners gleich weiter; beim ersten Mal stößt der Effekt oben an.
      void run();
    } catch (e) {
      setError(messageOf(e));
      setPhase('error');
    }
  }, [run]);

  const disconnect = useCallback(async () => {
    await updateFolderSync(NO_FOLDER);
    await running.current;
    await window.electronAPI?.syncForgetFolder?.();
    engine.current = null;
    setFolder(null);
    setOutcome(null);
    setError(null);
    setPhase('idle');
  }, []);

  const setPaused = useCallback((paused: boolean) => updateFolderSync({ paused }), []);
  const syncNow = useCallback(() => run(), [run]);
  const approve = useCallback(() => run(outcome?.ask?.key), [outcome, run]);
  const take = useCallback(
    async (offer: StackOffer, choice: StackChoice) => {
      if (!(await takeStack(offer.id, offer.stack, choice))) {
        notify('Der Stapel ließ sich nicht speichern.', { kind: 'error' });
        return;
      }
      setOutcome((o) => o && { ...o, stackOffers: o.stackOffers.filter((s) => s !== offer) });
      if (choice !== 'keep') notify('Der Stapel liegt jetzt im Kartenscanner.', { kind: 'success' });
      runQuietly();
    },
    [notify, runQuietly]
  );
  const undo = useCallback(async () => {
    await running.current;
    if (!(await undoMerge())) return;
    engine.current = null;
    setOutcome(null);
    notify('Der Stand vor dem Abgleich ist wiederhergestellt. Der Abgleich ist angehalten.', { kind: 'success' });
  }, [notify, undoMerge]);

  const api = useMemo<FolderSyncApi>(
    () => ({
      supported: folderPort() !== null,
      settings, folder, phase, error, progress, outcome, undoAt,
      connect, disconnect, setPaused, syncNow, approve, takeStack: take, undo,
    }),
    [settings, folder, phase, error, progress, outcome, undoAt, connect, disconnect, setPaused, syncNow, approve, take, undo]
  );
  return <Context.Provider value={api}>{children}</Context.Provider>;
};
