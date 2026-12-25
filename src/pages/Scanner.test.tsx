import { act, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CameraShot } from '../components/scanner/LiveCamera';
import Scanner from './Scanner';

const camera = vi.hoisted(() => ({ onCapture: (() => undefined) as (url: string, shot: unknown) => void }));
const platform = vi.hoisted(() => ({ mobile: false }));
vi.mock('../utils/platform', async (original) => ({ ...(await original<object>()), isMobileApp: () => platform.mobile }));
vi.mock('../components/scanner/LiveCamera', () => ({
  default: (props: { onCapture: typeof camera.onCapture }) => {
    camera.onCapture = props.onCapture;
    return null;
  },
}));
vi.mock('../context/FeedbackContext', () => ({ useFeedback: () => ({ notify: vi.fn(), confirm: vi.fn() }) }));
vi.mock('../components/catalog/CatalogCardDialog', () => ({ default: () => null }));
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
