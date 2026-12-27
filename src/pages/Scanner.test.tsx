import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CameraShot } from '../components/scanner/LiveCamera';
import { FeedbackProvider } from '../context/FeedbackContext';
import { DEFAULT_CATEGORIES } from '../types/models';
import Scanner from './Scanner';

const collection = vi.hoisted(() => ({ items: [] as unknown[], updateItem: vi.fn() }));
const camera = vi.hoisted(() => ({ paused: false, onCapture: (() => undefined) as (url: string, shot: unknown) => void }));
const platform = vi.hoisted(() => ({ mobile: false }));
vi.mock('../utils/platform', async (original) => ({ ...(await original<object>()), isMobileApp: () => platform.mobile }));
vi.mock('../components/scanner/LiveCamera', () => ({
  default: (props: { paused: boolean; onCapture: typeof camera.onCapture }) => {
    camera.paused = props.paused;
    camera.onCapture = props.onCapture;
    return null;
  },
}));
vi.mock('../components/catalog/CatalogCardDialog', () => ({
  default: (props: { onAdded: (category: object, id: string, name: string) => void }) => (
    <button onClick={() => props.onAdded(DEFAULT_CATEGORIES.find((c) => c.id === 'singles')!, 'neu', 'Felori')}>Übernehmen</button>
  ),
}));
vi.mock('../context/CollectionContext', async () => {
  const { DEFAULT_CATEGORIES: categories } = await import('../types/models');
  const actions = { updateItem: collection.updateItem, addItem: vi.fn(), deleteItem: vi.fn(), setItems: vi.fn() };
  return { useItemsData: () => collection.items, useCategoriesData: () => categories, useCollectionActions: () => actions };
});
vi.mock('../components/scanner/ScanResults', () => ({ default: () => <p>Treffer</p> }));
vi.mock('../services/cardScan', () => ({
  tcgdexSource: () => ({}),
  findScanCandidates: async (info: object) => ({
    info,
    candidates: [{ cardId: 'sv01-001', setId: 'sv01', setName: 'Karmesin', localId: '001', name: 'Felori', score: 100, matches: ['code', 'number', 'total'] }],
  }),
}));

const line = (text: string, y: number) => ({ text, x: 0.05, y, w: 0.4, h: 0.04, confidence: 1 });
const read = { lines: [line('Felori', 0.05), line('SVI DE 001/198', 0.94)], cardDetected: false };
const shot: CameraShot = { auto: true, turned: vi.fn(), unreadable: vi.fn() };

describe('Ergebnis unter der Kamera', () => {
  let recognize: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    platform.mobile = false;
    localStorage.setItem('collectodex_scanner_mode', 'camera');
    recognize = vi.fn().mockResolvedValue(read);
    window.electronAPI = { isScannerAvailable: async () => true, recognizeCard: recognize, storeGet: async () => undefined, storeSet: async () => true } as never;
  });

  it('bleibt beim nächsten Scan stehen, damit die Seite nicht springt', async () => {
    render(
      <MemoryRouter>
        <Scanner />
      </MemoryRouter>
    );
    await screen.findByRole('tab', { name: 'Kamera' });
    await act(async () => camera.onCapture('data:image/jpeg;base64,AA', shot));
    const form = await screen.findByText('Angaben korrigieren');
    expect(screen.getByText('Treffer')).toBeTruthy();

    // Zweiter Scan: Das Lesen läuft noch.
    let finish: (value: typeof read) => void = () => undefined;
    recognize.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    await act(async () => camera.onCapture('data:image/jpeg;base64,BB', shot));
    expect(screen.getByText('Karte wird gelesen …')).toBeTruthy();
    expect(screen.getByText('Angaben korrigieren')).toBe(form);
    expect(screen.getByText('Treffer')).toBeTruthy();

    await act(async () => finish(read));
    await waitFor(() => expect(screen.queryByText('Karte wird gelesen …')).toBeNull());
    expect(screen.getByText('Angaben korrigieren')).toBe(form);
  });

  it('steht am iPhone gleich nach der Kamera, vor allen weiteren Angaben', async () => {
    platform.mobile = true;
    render(
      <MemoryRouter>
        <Scanner />
      </MemoryRouter>
    );
    await screen.findByText('Halte eine Karte in den Rahmen');
    await act(async () => camera.onCapture('data:image/jpeg;base64,AA', shot));
    const strip = await screen.findByRole('button', { name: 'Felori öffnen' });
    const read = screen.getByText('Gelesen:');
    expect(strip.compareDocumentPosition(read) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Selten Gebrauchtes liegt hinter dem Zahnrad.
    expect(screen.queryByText('Stapel-Modus')).toBeNull();
  });
});

describe('Zuletzt übernommene Karte', () => {
  const singles = DEFAULT_CATEGORIES.find((c) => c.id === 'singles')!;
  const added = { id: 'neu', categoryId: 'singles', values: { name: 'Felori', quantity: 1 }, createdAt: new Date(), updatedAt: new Date() };
  const page = () => (
    <MemoryRouter>
      <FeedbackProvider>
        <Scanner />
      </FeedbackProvider>
    </MemoryRouter>
  );
  beforeEach(() => {
    platform.mobile = true;
    collection.items = [];
    collection.updateItem.mockClear();
    localStorage.setItem('collectodex_scanner_mode', 'camera');
    window.electronAPI = { isScannerAvailable: async () => true, recognizeCard: async () => read, storeGet: async () => undefined, storeSet: async () => true } as never;
  });
  const scanAndAdd = async () => {
    const view = render(page());
    await screen.findByText('Halte eine Karte in den Rahmen');
    expect(screen.queryByRole('region', { name: 'Zuletzt übernommen' })).toBeNull();
    await act(async () => camera.onCapture('data:image/jpeg;base64,AA', shot));
    fireEvent.click(await screen.findByRole('button', { name: 'Felori öffnen' }));
    collection.items = [added];
    fireEvent.click(screen.getByText('Übernehmen'));
    return view;
  };

  it('lässt sich direkt im Scanner bearbeiten, die Kamera wartet so lange', async () => {
    await scanAndAdd();
    expect(screen.getByRole('region', { name: 'Zuletzt übernommen' }).textContent).toContain(singles.name);
    expect(camera.paused).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Felori bearbeiten' }));
    expect(screen.getByText('Eintrag bearbeiten')).toBeTruthy();
    expect(camera.paused).toBe(true);

    fireEvent.change(screen.getByDisplayValue('Felori'), { target: { value: 'Felori NM' } });
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    expect(collection.updateItem).toHaveBeenCalledWith('neu', expect.objectContaining({ name: 'Felori NM' }));
    // Zurück im Scanner, mit dem Ergebnis von vorhin.
    await waitFor(() => expect(screen.queryByText('Eintrag bearbeiten')).toBeNull());
    expect(screen.getByRole('button', { name: 'Felori öffnen' })).toBeTruthy();
    expect(camera.paused).toBe(false);
  });

  it('lässt sich auch gleich aus der Meldung bearbeiten', async () => {
    await scanAndAdd();
    fireEvent.click(within(screen.getByText(/übernommen$/).closest('[role="status"]') as HTMLElement).getByText('Bearbeiten'));
    expect(screen.getByDisplayValue('Felori')).toBeTruthy();
    expect(screen.queryByText(/“ übernommen$/)).toBeNull();
  });

  it('verschwindet, wenn der Eintrag gelöscht ist', async () => {
    const view = await scanAndAdd();
    collection.items = [];
    view.rerender(page());
    expect(screen.queryByRole('region', { name: 'Zuletzt übernommen' })).toBeNull();
  });
});
