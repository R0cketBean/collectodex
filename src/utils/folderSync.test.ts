import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CollectionItem } from '../types/models';
import { deviceFile, FolderSync, summarize, type FolderPort, type FolderSyncSettings, type LocalState } from './folderSync';
import { addToStack } from './scanStack';
import { emptySyncState } from './syncState';

const ref = (name: string) => `cdx-image://local/${name}`;

/** Gemeinsamer Ordner im Speicher; die Uhr zählt jede geschriebene Datei. */
class Folder {
  files = new Map<string, { modified: number; json: string }>();
  images = new Set<string>();
  loading = new Set<string>();
  offline = false;
  clock = 0;
  port(own: Set<string>): FolderPort {
    const online = () => {
      if (this.offline) throw new Error('Ordner fehlt');
    };
    return {
      list: async () => {
        online();
        return [...this.files].map(([name, { modified }]) => ({ name, modified }));
      },
      read: async (name) => (this.loading.has(name) ? null : (this.files.get(name)?.json ?? null)),
      write: async (name, json) => {
        online();
        this.files.set(name, { modified: ++this.clock, json });
      },
      pushImages: async (refs) => {
        const todo = refs.filter((r) => own.has(r) && !this.images.has(r));
        todo.forEach((r) => this.images.add(r));
        return { copied: todo.length, failed: 0 };
      },
      pullImages: async (refs) => {
        const todo = refs.filter((r) => !own.has(r));
        const found = todo.filter((r) => this.images.has(r));
        found.forEach((r) => own.add(r));
        return { copied: found.length, missing: todo.filter((r) => !own.has(r)) };
      },
    };
  }
}

const item = (id: string, minute: number, extra: Partial<CollectionItem> = {}): CollectionItem => ({
  id,
  categoryId: 'c',
  values: { name: id },
  createdAt: new Date(2026, 0, 1),
  updatedAt: new Date(2026, 0, 1, 0, minute),
  ...extra,
});

class Device {
  images = new Set<string>();
  settings: FolderSyncSettings = { trusted: [], lastWritten: null };
  state: LocalState;
  snapshots: LocalState[] = [];
  sync: FolderSync;
  constructor(
    private folder: Folder,
    id: string,
    items: CollectionItem[] = []
  ) {
    this.state = {
      categories: [{ id: 'c', name: 'Karten', attributes: [], order: 0, createdAt: new Date(0), updatedAt: new Date(0) }],
      items,
      wishlist: [],
      catalogOwned: {},
      scanStack: [],
      sortStack: [],
      sync: emptySyncState(id),
    };
    this.sync = this.start();
  }
  /** Frisch gestartete App: Nichts mehr im Gedächtnis außer dem Gespeicherten. */
  start() {
    this.sync = new FolderSync(this.folder.port(this.images), {
      deviceName: `Gerät ${this.state.sync.device}`,
      read: async () => this.state,
      snapshot: async () => void this.snapshots.push(this.state),
      apply: async (compute) => {
        const { result, sync } = compute(this.state);
        const { categories, items, wishlist, catalogOwned } = result;
        this.state = { ...this.state, categories, items, wishlist, catalogOwned, sync };
      },
    });
    return this.sync;
  }
  async run(approve = false) {
    vi.advanceTimersByTime(1000);
    let out = await this.sync.run(this.settings);
    if (out.ask && approve) out = await this.sync.run(this.settings, { approved: out.ask.key });
    this.settings = out.settings;
    return out;
  }
  remove(id: string, minute: number) {
    const { sync } = this.state;
    this.state = {
      ...this.state,
      items: this.state.items.filter((i) => i.id !== id),
      sync: { ...sync, deleted: { ...sync.deleted, items: { ...sync.deleted.items, [id]: new Date(2026, 0, 1, 0, minute).toISOString() } } },
    };
  }
  put(entry: CollectionItem) {
    this.state = { ...this.state, items: [...this.state.items.filter((i) => i.id !== entry.id), entry] };
  }
  get ids() {
    return this.state.items.map((i) => i.id).sort();
  }
}

describe('Abgleich über den gemeinsamen Ordner', () => {
  let folder: Folder;
  let mac: Device;
  let phone: Device;
  beforeEach(async () => {
    vi.useFakeTimers({ now: new Date(2026, 5, 1) });
    folder = new Folder();
    mac = new Device(folder, 'mac', [item('Glurak', 1, { images: { bild: ref('a.webp') } }), item('Turtok', 1)]);
    mac.images.add(ref('a.webp'));
    phone = new Device(folder, 'phone');
    await mac.run();
  });

  /** Beide kennen sich und sind auf demselben Stand. */
  const connect = async () => {
    await phone.run(true);
    await mac.run(true);
  };

  it('fragt vor der ersten Übernahme und ändert bis dahin nichts', async () => {
    const out = await phone.run();
    expect(out.ask?.reason).toBe('first');
    expect(out.ask?.result.report.items.added).toEqual(['Glurak', 'Turtok']);
    expect(phone.ids).toEqual([]);
    expect(phone.images.size).toBe(0);
    expect(folder.files.has(deviceFile('phone'))).toBe(false);
  });

  it('bringt nach der Zustimmung Einträge und Bilder und merkt sich den Stand davor', async () => {
    const out = await phone.run(true);
    expect(phone.ids).toEqual(['Glurak', 'Turtok']);
    expect(phone.images).toEqual(new Set([ref('a.webp')]));
    expect(phone.snapshots[0].items).toEqual([]);
    expect(summarize(out.report!)).toBe('2 neu');
    expect(out.missingImages).toBe(0);
  });

  it('vertraut einem neuen Gerät ohne Rückfrage, wenn es nichts ändern würde', async () => {
    await phone.run(true);
    const out = await mac.run();
    expect(out.ask).toBeUndefined();
    expect(mac.settings.trusted).toEqual(['phone']);
  });

  it('kommt nach Änderungen auf beiden Seiten zum selben Stand', async () => {
    await connect();
    phone.put(item('Bisaflor', 5, { images: { bild: ref('b.jpg') } }));
    phone.images.add(ref('b.jpg'));
    phone.put(item('Turtok', 6, { values: { name: 'Turtok', currentValue: 9 } }));
    mac.put(item('Turtok', 4, { values: { name: 'Turtok', currentValue: 5 } }));
    mac.remove('Glurak', 7);
    await phone.run();
    await mac.run();
    await phone.run();
    await mac.run();
    for (const device of [mac, phone]) {
      expect(device.ids).toEqual(['Bisaflor', 'Turtok']);
      expect(device.state.items.find((i) => i.id === 'Turtok')?.values.currentValue).toBe(9);
      expect(device.images).toContain(ref('b.jpg'));
    }
  });

  it('kommt zur Ruhe: Ohne Änderung schreibt niemand mehr, auch nicht nach einem Neustart', async () => {
    await connect();
    await phone.run();
    const writes = folder.clock;
    for (let i = 0; i < 3; i += 1) {
      expect((await mac.run()).report).toBeUndefined();
      expect((await phone.run()).wrote).toBe(false);
    }
    mac.start();
    phone.start();
    await mac.run();
    await phone.run();
    expect(folder.clock).toBe(writes);
  });

  it('fragt nach, bevor ungewöhnlich viel gelöscht wird', async () => {
    for (let i = 0; i < 20; i += 1) mac.put(item(`Karte ${i}`, 1));
    await mac.run();
    await connect();
    for (let i = 0; i < 12; i += 1) mac.remove(`Karte ${i}`, 9);
    await mac.run();
    const out = await phone.run();
    expect(out.ask?.reason).toBe('deletions');
    expect(phone.ids).toHaveLength(22);
    await phone.run(true);
    expect(phone.ids).toHaveLength(10);
  });

  it('behält einen zurückgeholten Eintrag, auch wenn die Löschung schon verteilt war', async () => {
    await connect();
    mac.remove('Turtok', 5);
    await mac.run();
    await phone.run();
    expect(phone.ids).toEqual(['Glurak']);
    mac.put(item('Turtok', 6));
    for (let i = 0; i < 2; i += 1) for (const d of [mac, phone]) await d.run();
    expect([mac.ids, phone.ids]).toEqual([['Glurak', 'Turtok'], ['Glurak', 'Turtok']]);
  });

  it('eine leere Sammlung auf einem Gerät löscht nichts auf dem anderen', async () => {
    await connect();
    phone.state = { ...phone.state, items: [] };
    await phone.run();
    expect(phone.ids).toEqual(['Glurak', 'Turtok']);
    phone.state = { ...phone.state, items: [], sync: emptySyncState('phone') };
    await mac.run();
    expect(mac.ids).toEqual(['Glurak', 'Turtok']);
  });

  it('wartet auf Dateien, die noch geladen werden, und übernimmt sie danach', async () => {
    await connect();
    mac.put(item('Neu', 9));
    await mac.run();
    folder.loading.add(deviceFile('mac'));
    const out = await phone.run();
    expect(out.waiting).toBe(1);
    expect(phone.ids).not.toContain('Neu');
    folder.loading.clear();
    await phone.run();
    expect(phone.ids).toContain('Neu');
  });

  it('meldet fehlende Bilder und holt sie nach', async () => {
    folder.images.clear();
    expect((await phone.run(true)).missingImages).toBe(1);
    folder.images.add(ref('a.webp'));
    expect((await phone.run()).missingImages).toBe(0);
    expect(phone.images).toContain(ref('a.webp'));
  });

  it('lässt halbe, fremde und neuere Dateien liegen', async () => {
    folder.files.set(deviceFile('kaputt'), { modified: 1, json: '{"app":"Coll' });
    folder.files.set(deviceFile('neu'), { modified: 1, json: JSON.stringify({ version: 99, data: {} }) });
    folder.files.set(deviceFile('kopie'), folder.files.get(deviceFile('mac'))!);
    const out = await phone.run(true);
    expect([out.broken, out.newer]).toEqual([2, 1]);
    expect(phone.ids).toEqual(['Glurak', 'Turtok']);
  });

  it('schreibt den eigenen Stand neu, wenn die Datei im Ordner verschwunden ist', async () => {
    folder.files.clear();
    folder.images.clear();
    expect((await mac.run()).wrote).toBe(true);
    expect(folder.images.size).toBe(1);
  });

  it('ändert nichts, wenn der Ordner nicht erreichbar ist', async () => {
    folder.offline = true;
    await expect(phone.run(true)).rejects.toThrow('Ordner fehlt');
    expect(phone.ids).toEqual([]);
  });

  it('erkennt eine zweite Installation mit derselben Kennung', async () => {
    const clone = new Device(folder, 'mac', [item('Vom neuen Mac', 3)]);
    clone.settings = { ...mac.settings };
    mac.put(item('Neu', 9));
    await mac.run();
    expect((await clone.run()).cloned).toBe(true);
    expect(clone.ids).toEqual(['Vom neuen Mac']);
  });

  it('behält, was während des Ladens dazukommt', async () => {
    await connect();
    mac.put(item('Vom Mac', 9));
    await mac.run();
    const port = (phone.sync as unknown as { folder: FolderPort }).folder;
    const pull = port.pullImages;
    port.pullImages = async (refs) => {
      if (!phone.ids.includes('Gerade gescannt')) phone.put(item('Gerade gescannt', 10));
      return pull(refs);
    };
    await phone.run();
    expect(phone.ids).toEqual(['Gerade gescannt', 'Glurak', 'Turtok', 'Vom Mac']);
  });

  it('bietet Stapel nur an, statt sie zu übernehmen', async () => {
    await connect();
    phone.state = {
      ...phone.state,
      sortStack: addToStack([], { cardId: 'x', setId: 's', setName: 's', localId: '1', name: 'x', lang: 'de', variant: 'normal', quantity: 3 }),
    };
    await phone.run();
    const out = await mac.run();
    expect(mac.state.sortStack).toEqual([]);
    expect(out.stackOffers.map((o) => [o.device.name, o.id])).toEqual([['Gerät phone', 'sortStack']]);
  });

  it('kommt auch mit drei Geräten auf einen Stand', async () => {
    await connect();
    const pc = new Device(folder, 'pc', [item('Vom PC', 2)]);
    await pc.run(true);
    phone.put(item('Vom Handy', 3));
    for (let i = 0; i < 2; i += 1) for (const d of [phone, mac, pc]) await d.run(true);
    for (const d of [mac, phone, pc]) expect(d.ids).toEqual(['Glurak', 'Turtok', 'Vom Handy', 'Vom PC']);
  });
});
