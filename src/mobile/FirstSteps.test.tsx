import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import FirstSteps from './FirstSteps';
import { asksForStart, firstSteps, readFirstSteps, showsFirstSteps, updateFirstSteps } from './startGuide';
import ScannerStart from './ScannerStart';

const data = vi.hoisted(() => ({ items: [] as unknown[], owned: {} as Record<string, unknown>, connected: false, initialized: true }));
vi.mock('../context/CollectionContext', () => ({
  useItemsData: () => data.items,
  useDerived: () => ({ isInitialized: data.initialized }),
}));
vi.mock('../hooks/useCatalogOwned', () => ({ useCatalogOwned: () => data.owned, loadCatalogOwned: async () => data.owned }));
vi.mock('../hooks/folderSyncStore', () => ({
  useFolderSyncSettings: () => ({ connected: data.connected }),
  loadFolderSync: async () => ({ connected: data.connected }),
}));
vi.mock('../pages/Scanner', () => ({ default: () => <p>Kamera</p> }));

const show = () =>
  render(
    <MemoryRouter>
      <Routes>
        <Route path="/" element={<FirstSteps fallback={<p>Leer</p>} />} />
        <Route path="/abgleich" element={<p>Abgleich-Seite</p>} />
      </Routes>
    </MemoryRouter>
  );
const titles = () => screen.getAllByRole('link').map((l) => l.querySelector('.font-medium')?.textContent);
const facts = { itemCount: 0, scannedCount: 0, ownedCount: 0, connected: false };

describe('Einstieg am iPhone', () => {
  beforeEach(() => {
    localStorage.clear();
    Object.assign(data, { items: [], owned: {}, connected: false, initialized: true });
  });

  it('fragt nur auf einem leeren Gerät', () => {
    const state = readFirstSteps();
    expect(asksForStart(facts, state)).toBe(true);
    for (const used of [{ itemCount: 1 }, { scannedCount: 1 }, { ownedCount: 1 }, { connected: true }]) {
      expect(asksForStart({ ...facts, ...used }, state)).toBe(false);
    }
    expect(asksForStart(facts, { ...state, start: 'new' })).toBe(false);
  });

  it('verschwindet, wenn alles erledigt oder ausgeblendet ist, und verträgt kaputten Speicher', () => {
    const done = firstSteps({ itemCount: 1, scannedCount: 0, ownedCount: 1, connected: true }, { start: null });
    expect(showsFirstSteps(done, { dismissed: false })).toBe(false);
    expect(showsFirstSteps(firstSteps(facts, { start: null }), { dismissed: true })).toBe(false);
    localStorage.setItem('collectodex-iphone-einstieg', '{kaputt');
    expect(readFirstSteps()).toEqual({ start: null, dismissed: false, scannerSeen: false });
  });

  it('„Ja“ führt zum Abgleich; danach steht er bei den Schritten vorn', async () => {
    const { unmount } = show();
    fireEvent.click(await screen.findByRole('button', { name: 'Ja, hierher holen' }));
    expect(screen.getByText('Abgleich-Seite')).toBeTruthy();
    unmount();
    show();
    expect(await screen.findByText('0 von 3')).toBeTruthy();
    expect(titles()[0]).toBe('Abgleich einrichten');
  });

  it('„Nein“ zeigt die Schritte, hakt sie ab und lässt sich ausblenden', async () => {
    const first = show();
    fireEvent.click(await screen.findByRole('button', { name: 'Nein, neu anfangen' }));
    expect(titles()).toEqual(['Erste Karte scannen', 'Karten im Katalog abhaken', 'Abgleich einrichten']);
    first.unmount();
    data.items = [{}];
    const second = show();
    expect(await screen.findByText('1 von 3')).toBeTruthy();
    expect(titles()[0]).toBe('Erste Karte scannen (erledigt)');
    fireEvent.click(screen.getByRole('button', { name: 'Ausblenden' }));
    expect(screen.getByText('Leer')).toBeTruthy();
    second.unmount();
    show();
    expect(await screen.findByText('Leer')).toBeTruthy();
  });

  it('zeigt nichts, solange die Sammlung noch lädt', async () => {
    data.initialized = false;
    const { container } = show();
    await Promise.resolve();
    expect(container.textContent).toBe('');
  });

  it('erklärt den Scanner nur einmal, bevor die Kamera startet', () => {
    const page = <MemoryRouter><ScannerStart /></MemoryRouter>;
    const { unmount } = render(page);
    expect(screen.queryByText('Kamera')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Los geht’s' }));
    expect(screen.getByText('Kamera')).toBeTruthy();
    unmount();
    render(page);
    expect(screen.getByText('Kamera')).toBeTruthy();
    updateFirstSteps({ dismissed: true });
    expect(readFirstSteps()).toEqual({ start: null, dismissed: true, scannerSeen: true });
  });
});
