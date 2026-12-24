import { describe, expect, it } from 'vitest';
import type { Category, CollectionItem } from '../types/models';
import {
  appendStack, countStack, mergeCollections, reviveForReplace, stackSignature, suggestStack, withSeen, type MergeSide,
} from './mergeCollection';
import { addToStack, type StackEntry } from './scanStack';
import { emptySyncState, type SyncState } from './syncState';
import type { Wish } from './wishlist';

const T = (n: number) => `2026-12-${String(n).padStart(2, '0')}T12:00:00.000Z`;
const item = (id: string, day: number, extra: Partial<CollectionItem> = {}): CollectionItem => ({
  id, categoryId: 'singles', values: { name: id }, createdAt: new Date(T(1)), updatedAt: new Date(T(day)), ...extra,
});
const cat = (id: string, day: number, name = id): Category => ({
  id, name, attributes: [], order: 0, createdAt: new Date(T(1)), updatedAt: day ? new Date(T(day)) : new Date(0),
});
const wish = (cardId: string, day: number, extra: Partial<Wish> = {}): Wish => ({
  cardId, setId: 's', setName: 's', localId: '1', name: cardId, lang: 'de', variant: 'normal', addedAt: T(day), ...extra,
});
const sync = (device: string, extra: Partial<SyncState> = {}): SyncState => ({ ...emptySyncState(device), ...extra });
const gone = (kind: 'items' | 'categories' | 'wishes', id: string, day: number) =>
  ({ deleted: { ...emptySyncState('').deleted, [kind]: { [id]: T(day) } } });
const side = (extra: Partial<MergeSide>): MergeSide => ({
  categories: [cat('singles', 1)], items: [], wishlist: [], catalogOwned: {}, ...extra,
});
const ids = (list: { id: string }[]) => list.map((x) => x.id).sort();
/** Wie über eine Datei: Daten werden zu Text. */
const viaFile = (s: MergeSide): MergeSide => JSON.parse(JSON.stringify(s));

describe('mergeCollections', () => {
  it('behält Neues von beiden Seiten und nimmt je Eintrag die spätere Fassung', () => {
    const mac = side({ items: [item('a', 2), item('b', 5), item('mac', 3)] });
    const phone = side({ items: [item('a', 4, { values: { name: 'a neu' } }), item('b', 3), item('phone', 3)] });
    const r = mergeCollections(mac, viaFile(phone));
    expect(ids(r.items)).toEqual(['a', 'b', 'mac', 'phone']);
    expect(r.items.find((i) => i.id === 'a')?.values.name).toBe('a neu');
    expect(r.report.items).toMatchObject({ added: ['phone'], updated: ['a neu'], localNewer: ['b'], deleted: [] });
    expect([...r.takenItemIds].sort()).toEqual(['a', 'phone']);
  });

  it('löscht nur, was drüben als gelöscht vermerkt ist, und nicht, was danach noch geändert wurde', () => {
    const mac = side({ items: [item('fehlt', 2), item('weg', 2), item('geändert', 6)] });
    const phone = side({
      sync: sync('p', { deleted: { items: { weg: T(4), geändert: T(4) }, categories: {}, wishes: {} } }),
    });
    const r = mergeCollections(mac, phone);
    expect(ids(r.items)).toEqual(['fehlt', 'geändert']);
    expect(r.report.items.deleted).toEqual(['weg']);
    expect(r.deleted.items).toEqual({ weg: T(4) });
  });

  it('holt hier Gelöschtes nicht zurück, außer es wurde drüben danach geändert', () => {
    const mac = side({ sync: sync('m', { deleted: { items: { alt: T(4), neu: T(4) }, categories: {}, wishes: {} } }) });
    const r = mergeCollections(mac, side({ items: [item('alt', 2), item('neu', 5)] }));
    expect(ids(r.items)).toEqual(['neu']);
    expect(r.report.items).toMatchObject({ staysDeleted: ['alt'], added: ['neu'] });
  });

  it('ändert beim zweiten Einlesen derselben Datei nichts, und beide Seiten kommen zum selben Stand', () => {
    const mac = side({
      items: [item('a', 2, { valueTrail: [{ date: '2026-12-02', value: 1 }], purchaseOrders: ['1'] }), item('x', 2)],
      wishlist: [wish('w', 2)], catalogOwned: { s: { c1: ['normal'], c2: ['normal'] } },
      sync: sync('m', { ownedAt: { 's|c1|normal': T(2) } }),
    });
    const phone = side({
      items: [item('a', 4, { valueTrail: [{ date: '2026-12-04', value: 2 }], purchaseOrders: ['2'] }), item('y', 3)],
      catalogOwned: { s: { c3: ['reverse'] } },
      sync: sync('p', { ...gone('wishes', 'de:w:normal', 5), ownedAt: { 's|c1|normal': T(3) } }),
    });
    const here = mergeCollections(mac, viaFile(phone));
    const there = mergeCollections(phone, viaFile(mac));
    const plain = (r: typeof here) =>
      JSON.parse(JSON.stringify({ i: [...r.items].sort((a, b) => a.id.localeCompare(b.id)), w: r.wishlist, o: r.catalogOwned, d: r.deleted }));
    expect(plain(here)).toEqual(plain(there));
    expect(here.items.find((i) => i.id === 'a')?.valueTrail).toHaveLength(2);
    expect(here.items.find((i) => i.id === 'a')?.purchaseOrders?.slice().sort()).toEqual(['1', '2']);
    expect(here.catalogOwned).toEqual({ s: { c2: ['normal'], c3: ['reverse'] } });
    expect(here.wishlist).toEqual([]);

    const again = mergeCollections({ ...here, sync: sync('m', { deleted: here.deleted, ownedAt: here.ownedAt }) }, viaFile(phone));
    expect(again.items).toEqual(here.items);
    expect(here.changed).toBe(true);
    expect(again.changed).toBe(false);
    expect(again.takenItemIds.size).toBe(0);
    expect(again.report.items).toMatchObject({ added: [], updated: [], deleted: [] });
    expect(again.report.owned).toEqual({ added: 0, removed: 0 });
  });

  it('überschreibt angepasste Kategorien nicht mit den Standardkategorien eines neuen Geräts', () => {
    const mac = side({ categories: [cat('sealed', 2, 'Angepasst')] });
    const fresh = side({ categories: [cat('sealed', 0, 'Sealed Produkte')] });
    expect(mergeCollections(mac, fresh).categories[0].name).toBe('Angepasst');
    expect(mergeCollections(fresh, viaFile(mac)).categories[0].name).toBe('Angepasst');
  });

  it('behält eine gelöschte Kategorie, solange ein Eintrag in ihr übrig ist', () => {
    const mac = side({ categories: [cat('singles', 1), cat('extra', 1)], items: [item('neu', 6, { categoryId: 'extra' })] });
    const phone = side({ sync: sync('p', gone('categories', 'extra', 4)) });
    const here = mergeCollections(mac, phone);
    expect(ids(here.categories)).toEqual(['extra', 'singles']);
    expect(here.report.categories.deleted).toEqual([]);
    expect(here.deleted.categories).toEqual({});
    const there = mergeCollections(phone, viaFile(mac));
    expect(ids(there.categories)).toEqual(['extra', 'singles']);
    expect(there.report.categories).toMatchObject({ added: ['extra'], staysDeleted: [] });
    expect(ids(mergeCollections(side({ categories: mac.categories }), phone).categories)).toEqual(['singles']);
  });

  it('meldet Einträge, die seit dem letzten Abgleich auf beiden Seiten geändert wurden', () => {
    const phoneSync = sync('p', { seen: { m: T(3) } });
    const mac = side({ items: [item('beide', 5), item('nurHier', 5)], sync: sync('m') });
    const r = mergeCollections(mac, side({ items: [item('beide', 6), item('nurHier', 2)], sync: phoneSync }));
    expect(r.report.items.conflicts).toEqual([{ name: 'beide', winner: 'remote' }]);
    // Ohne gemeinsamen Stand (alte Sicherung) wird nichts behauptet.
    expect(mergeCollections(mac, side({ items: [item('beide', 6)] })).report.items.conflicts).toEqual([]);
  });

  it('führt Wünsche mit geändertem Zielpreis zusammen', () => {
    const r = mergeCollections(
      side({ wishlist: [wish('w', 2)] }),
      side({ wishlist: [wish('w', 2, { targetPrice: 5, updatedAt: T(4) }), wish('v', 3)] })
    );
    expect(r.wishlist.map((w) => [w.cardId, w.targetPrice])).toEqual([['w', 5], ['v', undefined]]);
  });
});

describe('Stapel', () => {
  const stack = (...cards: [string, number][]): StackEntry[] =>
    cards.reduce<StackEntry[]>((s, [cardId, quantity]) =>
      addToStack(s, { cardId, setId: 's', setName: 's', localId: '1', name: cardId, lang: 'de', variant: 'normal', quantity }), []);

  it('schlägt vor, was keine Karten verliert oder doppelt zählt', () => {
    expect(suggestStack(stack(['a', 1]), [], [])).toBeNull();
    expect(suggestStack(stack(['a', 1], ['b', 1]), stack(['b', 1], ['a', 1]), [])).toBeNull();
    expect(suggestStack(stack(['a', 1]), stack(['b', 1]), [])).toBe('append');
    expect(suggestStack(stack(['a', 1]), stack(['a', 2], ['b', 1]), [])).toBe('replace');
    expect(suggestStack(stack(['a', 2]), stack(['a', 1]), [])).toBe('keep');
    expect(suggestStack(stack(['c', 1]), stack(['b', 1]), [stackSignature(stack(['b', 1]))])).toBe('keep');
  });

  it('zählt beim Anhängen gleiche Karten zusammen; der eigene Preis hier hat Vorrang', () => {
    const merged = appendStack([{ ...stack(['a', 2])[0], ownPrice: 1 }], [{ ...stack(['a', 3])[0], ownPrice: 9 }, ...stack(['b', 1])]);
    expect(countStack(merged)).toBe(6);
    expect(merged.find((e) => e.cardId === 'a')).toMatchObject({ quantity: 5, ownPrice: 1 });
  });
});

describe('Ersetzen', () => {
  it('gibt zurückgebrachten Einträgen einen neuen Zeitpunkt, damit die alte Löschung sie nicht wieder entfernt', () => {
    const now = new Date(T(9));
    const backup = side({ items: [item('zurück', 2), item('normal', 2)] });
    const next = reviveForReplace(sync('m', gone('items', 'zurück', 4)), backup, now);
    expect(next.items.map((i) => i.updatedAt)).toEqual([now, new Date(T(2))]);
    expect(next.sync.deleted.items).toEqual({});
    const mac = { ...backup, items: next.items, sync: next.sync };
    expect(mergeCollections(mac, side({ sync: sync('p', gone('items', 'zurück', 4)) })).items).toHaveLength(2);
  });

  it('merkt sich nur neuere Stände fremder Geräte', () => {
    const s = withSeen(sync('m'), sync('p'), T(4));
    expect(s.seen).toEqual({ p: T(4) });
    expect(withSeen(s, sync('p'), T(3)).seen).toEqual({ p: T(4) });
    expect(withSeen(s, sync('m'), T(8)).seen).toEqual({ p: T(4) });
  });
});
