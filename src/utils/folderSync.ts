// Abgleich über einen gemeinsamen Ordner. Ohne React und ohne Dateisystem:
// Ordner und eigener Stand kommen als Schnittstellen herein, damit sich zwei
// Geräte im Test nachspielen lassen.
//
// Jedes Gerät schreibt nur seine eigene Datei mit dem vollständigen Stand und
// liest die der anderen. Zusammengeführt wird mit mergeCollections: Es ist
// beliebig oft wiederholbar und kommt überall zum selben Ergebnis – Reihenfolge
// und Zeitpunkt der Übertragung sind deshalb egal.

import type { CollectionItem } from '../types/models';
import { BACKUP_FORMAT_VERSION, validateBackup, wrapBackup, type BackupPayload } from './backup';
import { isImageRef } from './imageStorage';
import {
  mergeCollections,
  suggestStack,
  withSeen,
  type ListReport,
  type MergeResult,
  type MergeSide,
  type StackChoice,
} from './mergeCollection';
import type { StackEntry } from './scanStack';
import type { SyncState } from './syncState';

export type LocalState = MergeSide & { scanStack: StackEntry[]; sortStack: StackEntry[]; sync: SyncState };

export interface FolderPort {
  list: () => Promise<{ name: string; modified: number }[]>;
  read: (name: string) => Promise<string | null>;
  write: (name: string, json: string) => Promise<void>;
  pushImages: (refs: string[]) => Promise<{ copied: number; failed: number }>;
  pullImages: (refs: string[]) => Promise<{ copied: number; missing: string[] }>;
}

export interface LocalPort {
  deviceName: string;
  read: () => Promise<LocalState>;
  /** Merkt den Stand vor der Übernahme. Schlägt das fehl, wird nichts übernommen. */
  snapshot: () => Promise<void>;
  /**
   * Übernimmt den zusammengeführten Stand. `compute` rechnet mit dem Stand von
   * genau diesem Moment, damit keine Änderung verloren geht, die während des
   * Ladens entstanden ist.
   */
  apply: (compute: (local: LocalState) => MergedState) => Promise<void>;
}

export interface FolderSyncSettings {
  /** Geräte, deren erste Übernahme bestätigt ist. */
  trusted: string[];
  /** Exportzeitpunkt der zuletzt selbst geschriebenen Datei. */
  lastWritten: string | null;
}

/** Datei eines anderen Geräts. */
export interface RemoteDevice {
  id: string;
  name: string;
  exportedAt: string;
  data: BackupPayload & { sync: SyncState };
}

export interface MergedState {
  result: MergeResult;
  sync: SyncState;
}

export interface StackOffer {
  device: RemoteDevice;
  id: 'sortStack' | 'scanStack';
  stack: StackEntry[];
  choice: StackChoice;
}

export interface FolderSyncOutcome {
  /** Gesetzt, wenn erst der Nutzer zustimmen muss; dann wurde nichts verändert. */
  ask?: { reason: 'first' | 'deletions'; result: MergeResult; devices: RemoteDevice[]; key: string };
  /** Was übernommen wurde; fehlt, wenn es nichts Neues gab. */
  report?: MergeResult['report'];
  wrote: boolean;
  /** Bilder an Einträgen, die es hier (noch) nicht gibt. */
  missingImages: number;
  /** Eigene Bilder, die sich nicht in den Ordner legen ließen. */
  failedImages: number;
  devices: RemoteDevice[];
  stackOffers: StackOffer[];
  /** Dateien, die noch geladen werden, unlesbar oder aus einer neueren App-Version sind. */
  waiting: number;
  broken: number;
  newer: number;
  settings: FolderSyncSettings;
}

export const deviceFile = (id: string) => `geraet-${id}.json`;

export const imageRefs = (items: CollectionItem[]): string[] => [
  ...new Set(items.flatMap((item) => Object.values(item.images ?? {}).filter(isImageRef))),
];

/** Inhalt einer Datei ohne das, was sich bei jedem Lesen ändert – sonst schrieben sich zwei Geräte endlos gegenseitig an. */
const signature = ({ categories, items, wishlist, catalogOwned, scanStack, sortStack, sync }: BackupPayload): string =>
  JSON.stringify([categories, items, wishlist ?? [], catalogOwned ?? {}, scanStack ?? [], sortStack ?? [], sync?.deleted, sync?.ownedAt]);

const joinReports = (a: ListReport, b: ListReport): ListReport => ({
  added: [...a.added, ...b.added],
  updated: [...a.updated, ...b.updated],
  deleted: [...a.deleted, ...b.deleted],
  localNewer: [...a.localNewer, ...b.localNewer],
  staysDeleted: [...a.staysDeleted, ...b.staysDeleted],
  conflicts: [...a.conflicts, ...b.conflicts],
});

/** Führt die Stände mehrerer Geräte nacheinander mit dem eigenen zusammen. */
export const mergeDevices = (local: LocalState, remotes: RemoteDevice[]): MergedState => {
  let sync = local.sync;
  let result = mergeCollections(local, { ...local, sync: undefined });
  for (const remote of remotes) {
    const next = mergeCollections(
      { ...result, sync },
      { ...remote.data, wishlist: remote.data.wishlist ?? [], catalogOwned: remote.data.catalogOwned ?? {} }
    );
    sync = withSeen({ ...sync, deleted: next.deleted, ownedAt: next.ownedAt }, remote.data.sync, remote.exportedAt);
    result = {
      ...next,
      changed: result.changed || next.changed,
      takenItemIds: new Set([...result.takenItemIds, ...next.takenItemIds]),
      report: {
        items: joinReports(result.report.items, next.report.items),
        categories: joinReports(result.report.categories, next.report.categories),
        wishes: joinReports(result.report.wishes, next.report.wishes),
        owned: {
          added: result.report.owned.added + next.report.owned.added,
          removed: result.report.owned.removed + next.report.owned.removed,
        },
      },
    };
  }
  return { result, sync };
};

/** Würde ungewöhnlich viel gelöscht? Dann fragt die App lieber nach. */
export const deletesMuch = (local: LocalState, { report }: MergeResult): boolean => {
  const count = report.items.deleted.length;
  return count > 10 || (count >= 3 && count > local.items.length / 5);
};

const IMAGE_CHUNK = 10;
/** Dauert ein Schwung ohne Ergebnis so lange, hakt die Verbindung: später weiter. */
const STUCK_MS = 25_000;

const pullAll = async (folder: FolderPort, refs: string[], onProgress?: (done: number, total: number) => void): Promise<number> => {
  let missing = 0;
  for (let i = 0; i < refs.length; i += IMAGE_CHUNK) {
    const started = Date.now();
    const chunk = refs.slice(i, i + IMAGE_CHUNK);
    const pulled = await folder.pullImages(chunk);
    missing += pulled.missing.length;
    if (pulled.copied > 0) onProgress?.(Math.min(i + IMAGE_CHUNK, refs.length), refs.length);
    // Was danach käme, ist ungeprüft; gemeldet wird nur, was sicher fehlt.
    else if (Date.now() - started > STUCK_MS) break;
  }
  return missing;
};

type Parsed = { device: RemoteDevice } | { problem: 'broken' | 'newer' };

const parseDevice = (name: string, json: string): Parsed => {
  let raw: { version?: unknown; deviceName?: unknown };
  try {
    raw = JSON.parse(json);
  } catch {
    return { problem: 'broken' };
  }
  if (typeof raw?.version === 'number' && raw.version > BACKUP_FORMAT_VERSION) return { problem: 'newer' };
  const checked = validateBackup(raw);
  if (!checked.ok || !checked.exportedAt || !checked.data.sync || deviceFile(checked.data.sync.device) !== name) {
    return { problem: 'broken' };
  }
  const { sync } = checked.data;
  return {
    device: {
      id: sync.device,
      name: typeof raw.deviceName === 'string' && raw.deviceName ? raw.deviceName : 'Unbenanntes Gerät',
      exportedAt: checked.exportedAt,
      data: { ...checked.data, sync },
    },
  };
};

/** Ein laufender Abgleich merkt sich, was er schon gelesen hat. */
export class FolderSync {
  private known = new Map<string, { modified: number; parsed: Parsed }>();
  private written: string | null = null;
  private imagesDone = false;

  constructor(
    private folder: FolderPort,
    private local: LocalPort
  ) {}

  /**
   * Ein Durchgang: lesen, zusammenführen, eigenen Stand schreiben.
   * `approved` ist der Schlüssel der Rückfrage, der der Nutzer zugestimmt hat.
   */
  async run(
    settings: FolderSyncSettings,
    { approved, onProgress }: { approved?: string; onProgress?: (done: number, total: number) => void } = {}
  ): Promise<FolderSyncOutcome & { cloned?: boolean }> {
    const before = await this.local.read();
    const own = deviceFile(before.sync.device);
    const files = await this.folder.list();
    const outcome: FolderSyncOutcome = {
      wrote: false,
      missingImages: 0,
      failedImages: 0,
      devices: [],
      stackOffers: [],
      waiting: 0,
      broken: 0,
      newer: 0,
      settings,
    };

    for (const { name, modified } of files) {
      const seen = this.known.get(name);
      let parsed = seen?.modified === modified ? seen.parsed : null;
      if (!parsed) {
        const json = await this.folder.read(name);
        if (json === null) {
          outcome.waiting += 1;
          // Den zuletzt gelesenen Stand weiter nutzen, bis der neue da ist.
          parsed = seen?.parsed ?? null;
        } else {
          parsed = parseDevice(name, json);
          this.known.set(name, { modified, parsed });
        }
      }
      if (!parsed) continue;
      if ('problem' in parsed) {
        if (name !== own) outcome[parsed.problem] += 1;
      } else if (name !== own) outcome.devices.push(parsed.device);
      else if (settings.lastWritten && parsed.device.exportedAt > settings.lastWritten) {
        // Eine andere Installation schreibt unter derselben Kennung, z. B. nach
        // dem Umzug auf einen neuen Mac. Der Aufrufer vergibt eine neue.
        return { ...outcome, cloned: true };
      } else this.written ??= signature(parsed.device.data);
    }
    if (!files.some((f) => f.name === own)) {
      this.written = null;
      this.imagesDone = false;
    }
    // Neuester Stand zuerst: Was dort gelöscht ist, taucht aus alten Dateien gar nicht erst auf.
    outcome.devices.sort((a, b) => b.exportedAt.localeCompare(a.exportedAt));

    // Immer gegen alle Geräte prüfen, auch schon gelesene: Hat dieses Gerät
    // Einträge verloren (ohne dass sie gelöscht wurden), kommen sie so zurück.
    const { devices } = outcome;
    const { result } = mergeDevices(before, devices);
    const isNew = (d: RemoteDevice) => !settings.trusted.includes(d.id);
    if (result.changed) {
      const key = devices.map((d) => `${d.id}@${d.exportedAt}`).join('|');
      const reason = devices.some(isNew) ? 'first' : deletesMuch(before, result) ? 'deletions' : null;
      if (reason && approved !== key) return { ...outcome, ask: { reason, result, devices, key } };

      // Bilder zuerst, damit übernommene Einträge gleich vollständig aussehen.
      await pullAll(this.folder, imageRefs(result.items), onProgress);
      await this.local.snapshot();
      outcome.report = result.report;
    }
    if (result.changed || devices.some((d) => isNew(d) || before.sync.seen[d.id] !== d.exportedAt)) {
      await this.local.apply((now) => mergeDevices(now, devices));
      outcome.settings = { ...settings, trusted: [...new Set([...settings.trusted, ...devices.map((d) => d.id)])] };
    }

    const state = await this.local.read();
    const refs = imageRefs(state.items);
    // Auch ohne Neues: Bilder, die beim letzten Mal noch unterwegs waren.
    outcome.missingImages = await pullAll(this.folder, refs, onProgress);

    const next = signature(state);
    if (next !== this.written || !this.imagesDone) {
      outcome.failedImages = (await this.folder.pushImages(refs)).failed;
      this.imagesDone = outcome.failedImages === 0;
    }
    if (next !== this.written) {
      const envelope = { ...wrapBackup(state), deviceName: this.local.deviceName };
      await this.folder.write(own, JSON.stringify(envelope));
      this.written = next;
      outcome.wrote = true;
      outcome.settings = { ...outcome.settings, lastWritten: envelope.exportedAt };
    }

    outcome.stackOffers = outcome.devices.flatMap((device) =>
      (['sortStack', 'scanStack'] as const).flatMap((id): StackOffer[] => {
        const stack = device.data[id] ?? [];
        const choice = suggestStack(state[id], stack, state.sync.stacks);
        return choice && choice !== 'keep' ? [{ device, id, stack, choice }] : [];
      })
    );
    return outcome;
  }
}

const count = (n: number, one: string, many: string) => (n === 0 ? null : `${n} ${n === 1 ? one : many}`);

/** Kurze Meldung nach einer Übernahme, z. B. „3 neu, 1 geändert“. */
export const summarize = ({ items, categories, wishes, owned }: MergeResult['report']): string => {
  const lists = [items, categories, wishes];
  const sum = (pick: 'added' | 'updated' | 'deleted') => lists.reduce((n, r) => n + r[pick].length, 0);
  const parts = [
    count(sum('added'), 'neu', 'neu'),
    count(sum('updated'), 'geändert', 'geändert'),
    count(sum('deleted'), 'gelöscht', 'gelöscht'),
    count(owned.added + owned.removed, 'Häkchen im Katalog', 'Häkchen im Katalog'),
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(', ') : 'Wertverlauf ergänzt';
};
