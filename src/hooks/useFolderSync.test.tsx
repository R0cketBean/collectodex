// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CollectionItem } from '../types/models';

// Zusammenspiel in der Oberfläche: eigener Speicher, Ordner im Arbeitsspeicher.

const item = (id: string, day: number): CollectionItem => ({
  id,
  categoryId: 'c',
  values: { name: id },
  createdAt: new Date(2026, 0, 1),
  updatedAt: new Date(2026, 0, day),
});
const category = { id: 'c', name: 'Karten', attributes: [], order: 0, createdAt: new Date(0), updatedAt: new Date(0) };

const phoneFile = (items: CollectionItem[], deleted: Record<string, string> = {}, exportedAt = '2026-02-01T10:00:00.000Z') =>
  JSON.stringify({
    app: 'CollectODex',
    version: 1,
    exportedAt,
    deviceName: 'iPhone',
    data: {
      categories: [category],
      items,
      sync: { device: 'phone', deleted: { items: deleted, categories: {}, wishes: {} }, ownedAt: {}, seen: {}, stacks: [] },
    },
  });

const setup = async (store: Record<string, unknown>, files: Record<string, string>, list?: () => Promise<never>) => {
  vi.resetModules();
  let modified = 0;
  const stamps: Record<string, number> = Object.fromEntries(Object.keys(files).map((n) => [n, ++modified]));
  window.electronAPI = {
    storeGet: async (key: string) => (store[key] === undefined ? null : JSON.parse(JSON.stringify(store[key]))),
    storeSet: async (key: string, value: unknown) => {
      store[key] = JSON.parse(JSON.stringify(value));
      return true;
    },
    syncChooseFolder: async () => ({ name: 'iCloud Drive', device: 'Mac', available: true }),
    syncFolderInfo: async () => ({ name: 'iCloud Drive', device: 'Mac', available: true }),
    syncForgetFolder: async () => undefined,
    syncListFiles: list ?? (async () => Object.keys(files).map((name) => ({ name, modified: stamps[name] }))),
    syncReadFile: async (name: string) => files[name] ?? null,
    syncWriteFile: async (name: string, json: string) => {
      files[name] = json;
      stamps[name] = ++modified;
    },
    syncPushImages: async () => ({ copied: 0, failed: 0 }),
    syncPullImages: async () => ({ copied: 0, missing: [] }),
  } as unknown as typeof window.electronAPI;
  const { CollectionProvider, useItemsData } = await import('../context/CollectionContext');
  const { FeedbackProvider } = await import('../context/FeedbackContext');
  const { FolderSyncProvider } = await import('./useFolderSync');
  const { default: Section } = await import('../components/sync/FolderSyncSection');
  const Names = () => <output data-testid="namen">{useItemsData().map((i) => i.id).sort().join(',')}</output>;
  render(
    <CollectionProvider>
      <FeedbackProvider>
        <FolderSyncProvider>
          <Section />
          <Names />
        </FolderSyncProvider>
      </FeedbackProvider>
    </CollectionProvider>
  );
  await act(async () => undefined);
};

const names = () => screen.getByTestId('namen').textContent;

describe('Abgleich in der App', () => {
  let store: Record<string, unknown>;
  let files: Record<string, string>;
  beforeEach(() => {
    localStorage.clear();
    store = {
      pokemon_collection_categories: [category],
      pokemon_collection_items: [item('Glurak', 1), item('Turtok', 1)],
      collectodex_sync: { device: 'mac', deleted: {}, ownedAt: {}, seen: {}, stacks: [] },
    };
    files = {};
  });
  afterEach(() => {
    cleanup();
    delete window.electronAPI;
  });

  it('richtet den Ordner ein, zeigt die Vorschau, übernimmt und nimmt zurück', async () => {
    files['geraet-phone.json'] = phoneFile([item('Bisaflor', 3)]);
    await setup(store, files);
    fireEvent.click(screen.getByRole('button', { name: 'Ordner wählen' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Ansehen' }));
    expect(screen.getByText('Bisaflor')).toBeInTheDocument();
    expect(names()).toBe('Glurak,Turtok');

    fireEvent.click(screen.getByRole('button', { name: 'Abgleichen' }));
    await waitFor(() => expect(names()).toBe('Bisaflor,Glurak,Turtok'));
    await waitFor(() => expect(files['geraet-mac.json']).toBeDefined());
    expect(JSON.parse(files['geraet-mac.json']).data.items).toHaveLength(3);
    expect(store.pokemon_collection_items).toHaveLength(3);
    expect(await screen.findByText('Abgeglichen: 1 neu')).toBeInTheDocument();

    fireEvent.click(await screen.findByRole('button', { name: /zurücknehmen/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Zurücknehmen' }));
    await waitFor(() => expect(names()).toBe('Glurak,Turtok'));
    // Angehalten, damit es nicht sofort wiederkommt.
    expect(await screen.findByText('Angehalten')).toBeInTheDocument();
    expect(names()).toBe('Glurak,Turtok');
  });

  it('gleicht bekannte Geräte beim Start ohne Rückfrage ab, auch Löschungen', async () => {
    store.collectodex_folder_sync = { connected: true, trusted: ['phone'] };
    files['geraet-phone.json'] = phoneFile([item('Glurak', 5)], { Turtok: '2026-01-04T00:00:00.000Z' });
    await setup(store, files);
    await waitFor(() => expect(names()).toBe('Glurak'));
    expect(await screen.findByText('Abgeglichen: 1 geändert, 1 gelöscht')).toBeInTheDocument();
    expect(screen.getByText(/iPhone: Stand vom/)).toBeInTheDocument();
  });

  it('meldet einen Ordner, der sich nicht lesen lässt, und behält alles', async () => {
    store.collectodex_folder_sync = { connected: true, trusted: ['phone'] };
    files['geraet-phone.json'] = phoneFile([], { Glurak: '2026-01-04T00:00:00.000Z' });
    await setup(store, files, async () => {
      throw new Error("Error invoking remote method 'sync:list': Error: Ordner nicht erreichbar");
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(/^Ordner nicht erreichbar$/);
    expect(names()).toBe('Glurak,Turtok');
    expect(files['geraet-mac.json']).toBeUndefined();
  });
});
