// Zusammenführen zweier Stände der Sammlung (#172). Reine Funktionen ohne
// React und Speicher.
//
// Je Eintrag gewinnt die spätere Änderung. Was auf einer Seite nur fehlt, gilt
// als neu auf der anderen – gelöscht wird allein, was dort als gelöscht
// vermerkt ist. Beide Seiten kommen dadurch zum selben Ergebnis, egal wer
// zuerst einliest, und dieselbe Datei zweimal ändert nichts.

import type { CatalogVariant, Category, CollectionItem, ValuePoint } from '../types/models';
import { coerceOwnedMap, type OwnedMap } from './catalogOwnership';
import type { StackEntry } from './scanStack';
import { ownedKey, timeOf, type Stamps, type SyncState } from './syncState';
import { MAX_VALUE_POINTS } from './valueTrail';
import { wishKey, type Wish } from './wishlist';

export interface MergeSide {
  categories: Category[];
  items: CollectionItem[];
  wishlist: Wish[];
  catalogOwned: OwnedMap;
  /** Fehlt in Sicherungen aus älteren Versionen. */
  sync?: SyncState;
}

export interface ListReport {
  added: string[];
  updated: string[];
  deleted: string[];
  /** Hier später geändert als in der Datei; bleibt, wie es ist. */
  localNewer: string[];
  /** In der Datei noch enthalten, hier inzwischen gelöscht. */
  staysDeleted: string[];
  /** Seit dem letzten Abgleich auf beiden Seiten geändert. */
  conflicts: { name: string; winner: 'local' | 'remote' }[];
}

export interface MergeResult extends Omit<MergeSide, 'sync'> {
  deleted: SyncState['deleted'];
  ownedAt: Stamps;
  /** Einträge, deren Fassung aus der Datei stammt (ihre Bilder müssen abgelegt werden). */
  takenItemIds: Set<string>;
  /** `false`, wenn die Datei hier nichts ändern würde. */
  changed: boolean;
  report: {
    items: ListReport;
    categories: ListReport;
    wishes: ListReport;
    owned: { added: number; removed: number };
  };
}

const laterStamps = (a: Stamps, b: Stamps): Stamps => {
  const result = { ...a };
  for (const [key, at] of Object.entries(b)) if (timeOf(at) > timeOf(result[key])) result[key] = at;
  return result;
};

interface ListRules<T> {
  key: (entry: T) => string;
  time: (entry: T) => number;
  name: (entry: T) => string;
  /** Übernimmt aus der unterlegenen Fassung, was sich ohne Widerspruch ergänzen lässt. */
  combine?: (winner: T, other: T) => T;
}

const mergeList = <T,>(
  local: T[],
  remote: T[],
  localDeleted: Stamps,
  remoteDeleted: Stamps,
  /** Zeitpunkt des letzten gemeinsamen Stands; `null`, wenn unbekannt. */
  common: number | null,
  { key, time, name, combine = (winner) => winner }: ListRules<T>
) => {
  const report: ListReport = { added: [], updated: [], deleted: [], localNewer: [], staysDeleted: [], conflicts: [] };
  const taken = new Set<string>();
  const byKey = new Map(remote.map((r) => [key(r), r]));
  const localKeys = new Set(local.map(key));
  const list: T[] = [];

  for (const l of local) {
    const id = key(l);
    const r = byKey.get(id);
    if (!r) {
      if (id in remoteDeleted && timeOf(remoteDeleted[id]) >= time(l)) report.deleted.push(name(l));
      else list.push(l);
      continue;
    }
    const remoteWins = time(r) > time(l);
    if (remoteWins) {
      taken.add(id);
      report.updated.push(name(r));
      list.push(combine(r, l));
    } else {
      if (time(l) > time(r)) report.localNewer.push(name(l));
      list.push(combine(l, r));
    }
    if (common !== null && time(l) !== time(r) && Math.min(time(l), time(r)) > common) {
      report.conflicts.push({ name: name(remoteWins ? r : l), winner: remoteWins ? 'remote' : 'local' });
    }
  }
  for (const r of remote) {
    const id = key(r);
    if (localKeys.has(id)) continue;
    if (id in localDeleted && timeOf(localDeleted[id]) >= time(r)) {
      report.staysDeleted.push(name(r));
      continue;
    }
    taken.add(id);
    report.added.push(name(r));
    list.push(r);
  }
  const deleted = laterStamps(localDeleted, remoteDeleted);
  for (const entry of list) delete deleted[key(entry)];
  return { list, deleted, taken, report };
};

const mergeTrail = (winner: ValuePoint[] = [], other: ValuePoint[] = []): ValuePoint[] => {
  const days = new Set(winner.map((p) => p.date));
  const extra = other.filter((p) => !days.has(p.date));
  if (extra.length === 0) return winner;
  return [...winner, ...extra].sort((a, b) => a.date.localeCompare(b.date)).slice(-MAX_VALUE_POINTS);
};

// Wertverlauf und Bestellnummern ergänzen sich: Fehlende Tage gingen sonst
// verloren, und eine Bestellung ließe sich ein zweites Mal übernehmen.
const combineItems = (winner: CollectionItem, other: CollectionItem): CollectionItem => {
  const trail = mergeTrail(winner.valueTrail, other.valueTrail);
  const orders = [...new Set([...(winner.purchaseOrders ?? []), ...(other.purchaseOrders ?? [])])];
  const sameTrail = trail.length === (winner.valueTrail?.length ?? 0);
  const sameOrders = orders.length === (winner.purchaseOrders?.length ?? 0);
  if (sameTrail && sameOrders) return winner;
  return { ...winner, ...(sameTrail ? {} : { valueTrail: trail }), ...(sameOrders ? {} : { purchaseOrders: orders }) };
};

const VARIANTS: CatalogVariant[] = ['normal', 'reverse'];

const mergeOwned = (local: OwnedMap, remote: OwnedMap, localAt: Stamps, remoteAt: Stamps) => {
  const merged: OwnedMap = {};
  let added = 0;
  let removed = 0;
  for (const setKey of new Set([...Object.keys(local), ...Object.keys(remote)])) {
    for (const cardId of new Set([...Object.keys(local[setKey] ?? {}), ...Object.keys(remote[setKey] ?? {})])) {
      const variants = VARIANTS.filter((variant) => {
        const here = local[setKey]?.[cardId]?.includes(variant) ?? false;
        const there = remote[setKey]?.[cardId]?.includes(variant) ?? false;
        if (here === there) return here;
        const key = ownedKey(setKey, cardId, variant);
        const [a, b] = [timeOf(localAt[key]), timeOf(remoteAt[key])];
        // Ohne Zeitpunkte (Häkchen aus älteren Versionen) bleibt der Haken.
        const result = a === b ? true : a > b ? here : there;
        if (result && !here) added += 1;
        if (!result && here) removed += 1;
        return result;
      });
      if (variants.length > 0) (merged[setKey] ??= {})[cardId] = variants;
    }
  }
  return { owned: coerceOwnedMap(merged), ownedAt: laterStamps(localAt, remoteAt), added, removed };
};

/** Letzter gemeinsamer Stand beider Geräte; `null`, wenn sie sich noch nicht kennen. */
const commonTime = (local?: SyncState, remote?: SyncState): number | null => {
  if (!local || !remote) return null;
  const time = Math.max(timeOf(local.seen[remote.device]), timeOf(remote.seen[local.device]));
  return time > 0 ? time : null;
};

const itemName = (item: CollectionItem) => String(item.values?.name || 'Eintrag ohne Namen');

export const mergeCollections = (local: MergeSide, remote: MergeSide): MergeResult => {
  const none = { items: {}, categories: {}, wishes: {} };
  const [ld, rd] = [local.sync?.deleted ?? none, remote.sync?.deleted ?? none];
  const common = commonTime(local.sync, remote.sync);

  const items = mergeList(local.items, remote.items, ld.items, rd.items, common, {
    key: (i) => i.id,
    time: (i) => timeOf(i.updatedAt),
    name: itemName,
    combine: combineItems,
  });
  const categories = mergeList(local.categories, remote.categories, ld.categories, rd.categories, common, {
    key: (c) => c.id,
    time: (c) => timeOf(c.updatedAt),
    name: (c) => c.name,
  });
  const wishes = mergeList(local.wishlist, remote.wishlist, ld.wishes, rd.wishes, common, {
    key: wishKey,
    time: (w) => timeOf(w.updatedAt ?? w.addedAt),
    name: (w) => w.name,
  });

  // Eine gelöschte Kategorie bleibt, solange ein Eintrag in ihr übrig ist –
  // sonst wäre er da, aber nirgends zu sehen.
  const present = new Set(categories.list.map((c) => c.id));
  for (const id of new Set(items.list.map((i) => i.categoryId))) {
    if (present.has(id)) continue;
    const here = local.categories.find((c) => c.id === id);
    const category = here ?? remote.categories.find((c) => c.id === id);
    if (!category) continue;
    categories.list.push(category);
    delete categories.deleted[id];
    const { report } = categories;
    if (here) report.deleted.splice(report.deleted.indexOf(category.name), 1);
    else {
      report.staysDeleted.splice(report.staysDeleted.indexOf(category.name), 1);
      report.added.push(category.name);
    }
  }

  const owned = mergeOwned(local.catalogOwned, remote.catalogOwned, local.sync?.ownedAt ?? {}, remote.sync?.ownedAt ?? {});

  const incoming = [items, categories, wishes].some(
    ({ report }) => report.added.length + report.updated.length + report.deleted.length > 0
  );
  // Ergänzter Wertverlauf oder Bestellnummern: gleiche Einträge, aber neue Objekte.
  const completed = items.list.some((item, i) => item !== local.items[i]);

  return {
    changed: incoming || completed || owned.added + owned.removed > 0,
    categories: [...categories.list].sort((a, b) => a.order - b.order),
    items: items.list,
    wishlist: wishes.list,
    catalogOwned: owned.owned,
    deleted: { items: items.deleted, categories: categories.deleted, wishes: wishes.deleted },
    ownedAt: owned.ownedAt,
    takenItemIds: items.taken,
    report: {
      items: items.report,
      categories: categories.report,
      wishes: wishes.report,
      owned: { added: owned.added, removed: owned.removed },
    },
  };
};

// --- Stapel des Kartenscanners ----------------------------------------------
// Ein Stapel ist eine Zählung ohne eigene Kennung je Karte. Ob zwei Stapel
// dieselben Karten meinen, weiß nur der Nutzer; hier entsteht ein Vorschlag.

export type StackChoice = 'append' | 'replace' | 'keep';

export const stackSignature = (stack: StackEntry[]): string =>
  stack.map((e) => `${e.key}=${e.quantity}`).sort().join(';');

export const countStack = (stack: StackEntry[]): number => stack.reduce((n, e) => n + e.quantity, 0);

const contains = (big: StackEntry[], small: StackEntry[]) => {
  const quantities = new Map(big.map((e) => [e.key, e.quantity]));
  return small.every((e) => (quantities.get(e.key) ?? 0) >= e.quantity);
};

/** Vorschlag für den Stapel aus der Datei; `null`, wenn es nichts zu entscheiden gibt. */
export const suggestStack = (local: StackEntry[], remote: StackEntry[], seen: string[]): StackChoice | null => {
  if (remote.length === 0 || stackSignature(local) === stackSignature(remote)) return null;
  if (seen.includes(stackSignature(remote)) || contains(local, remote)) return 'keep';
  return contains(remote, local) ? 'replace' : 'append';
};

/** Hängt den Stapel an: gleiche Karten zählen zusammen, der eigene Preis hier hat Vorrang. */
export const appendStack = (local: StackEntry[], remote: StackEntry[]): StackEntry[] => {
  const extra = new Map(remote.map((e) => [e.key, e]));
  const merged = local.map((e) => {
    const other = extra.get(e.key);
    extra.delete(e.key);
    return other ? { ...other, ...e, quantity: e.quantity + other.quantity } : e;
  });
  return [...extra.values(), ...merged];
};

// --- Ersetzen ----------------------------------------------------------------

/**
 * Bereitet „Ersetzen“ vor: Was die Sicherung zurückbringt, obwohl es hier
 * gelöscht wurde, gilt als gerade geändert. Sonst würde der nächste Abgleich
 * mit einem Gerät, das die Löschung kennt, es wieder entfernen.
 */
export const reviveForReplace = (current: SyncState, payload: MergeSide, now = new Date()) => {
  const theirs = payload.sync;
  const at = now.toISOString();
  const revived = (stamps: Stamps, id: string, time: number) => id in stamps && timeOf(stamps[id]) >= time;
  const deleted = {
    items: laterStamps(current.deleted.items, theirs?.deleted.items ?? {}),
    categories: laterStamps(current.deleted.categories, theirs?.deleted.categories ?? {}),
    wishes: laterStamps(current.deleted.wishes, theirs?.deleted.wishes ?? {}),
  };
  const items = payload.items.map((i) => (revived(deleted.items, i.id, timeOf(i.updatedAt)) ? { ...i, updatedAt: now } : i));
  const categories = payload.categories.map((c) =>
    revived(deleted.categories, c.id, timeOf(c.updatedAt)) ? { ...c, updatedAt: now } : c
  );
  const wishlist = payload.wishlist.map((w) =>
    revived(deleted.wishes, wishKey(w), timeOf(w.updatedAt ?? w.addedAt)) ? { ...w, updatedAt: at } : w
  );
  for (const i of items) delete deleted.items[i.id];
  for (const c of categories) delete deleted.categories[c.id];
  for (const w of wishlist) delete deleted.wishes[wishKey(w)];
  const ownedAt: Stamps = { ...theirs?.ownedAt };
  for (const [key, mine] of Object.entries(current.ownedAt)) if (timeOf(mine) > timeOf(ownedAt[key])) ownedAt[key] = at;
  return { items, categories, wishlist, sync: { ...current, deleted, ownedAt } };
};

/** Merkt, welcher Stand des anderen Geräts eingelesen wurde. */
export const withSeen = (sync: SyncState, from: SyncState | undefined, exportedAt: string | null): SyncState => {
  if (!from || !exportedAt || from.device === sync.device) return sync;
  return timeOf(exportedAt) > timeOf(sync.seen[from.device])
    ? { ...sync, seen: { ...sync.seen, [from.device]: exportedAt } }
    : sync;
};

const STACKS_REMEMBERED = 20;

export const withStackTaken = (sync: SyncState, stack: StackEntry[]): SyncState => {
  const signature = stackSignature(stack);
  return { ...sync, stacks: [...sync.stacks.filter((s) => s !== signature), signature].slice(-STACKS_REMEMBERED) };
};
