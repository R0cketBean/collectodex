// Abgleich zwischen Geräten (#172): was neben den Daten selbst nötig ist, um
// zwei Stände zusammenzuführen – gemerkte Löschungen und Zeitpunkte.

import type { CatalogVariant } from '../types/models';

/** Kennung → ISO-Zeitpunkt. */
export type Stamps = Record<string, string>;

export interface SyncState {
  /** Zufällige Kennung dieser Installation. */
  device: string;
  /** Gelöschtes mit Zeitpunkt; ohne diese Liste sähe die andere Seite nur, dass etwas fehlt. */
  deleted: { items: Stamps; categories: Stamps; wishes: Stamps };
  /** Letzte Änderung je Häkchen im Katalog (Schlüssel: `ownedKey`). */
  ownedAt: Stamps;
  /** Gerät → Zeitpunkt des Exports, der von dort zuletzt eingelesen wurde. */
  seen: Stamps;
  /** Schon übernommene Stapel (Kennzeichen aus `stackSignature`), damit keiner doppelt angehängt wird. */
  stacks: string[];
}

export type DeletedKind = keyof SyncState['deleted'];

export const emptySyncState = (device: string): SyncState => ({
  device,
  deleted: { items: {}, categories: {}, wishes: {} },
  ownedAt: {},
  seen: {},
  stacks: [],
});

export const ownedKey = (setKey: string, cardId: string, variant: CatalogVariant) => `${setKey}|${cardId}|${variant}`;

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Zeitpunkt in Millisekunden; 0 für alles Unlesbare. */
export const timeOf = (value: unknown): number => {
  const time = value instanceof Date ? value.getTime() : typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isFinite(time) ? time : 0;
};

const coerceStamps = (raw: unknown): Stamps =>
  isObject(raw)
    ? Object.fromEntries(Object.entries(raw).filter((e): e is [string, string] => typeof e[1] === 'string' && timeOf(e[1]) > 0))
    : {};

/** Bereinigt gespeicherte/importierte Daten; `null`, wenn die Gerätekennung fehlt. */
export const coerceSyncState = (raw: unknown): SyncState | null => {
  if (!isObject(raw) || typeof raw.device !== 'string' || raw.device === '') return null;
  const deleted = isObject(raw.deleted) ? raw.deleted : {};
  return {
    device: raw.device,
    deleted: {
      items: coerceStamps(deleted.items),
      categories: coerceStamps(deleted.categories),
      wishes: coerceStamps(deleted.wishes),
    },
    ownedAt: coerceStamps(raw.ownedAt),
    seen: coerceStamps(raw.seen),
    stacks: Array.isArray(raw.stacks) ? raw.stacks.filter((s): s is string => typeof s === 'string') : [],
  };
};
