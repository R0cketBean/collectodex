import { fireEvent, render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { RankedCandidate } from '../../utils/cardScan';
import ScanStrip from './ScanStrip';

vi.mock('../../services/tcgdex', async (original) => ({
  ...(await original<object>()),
  fetchCard: async () => ({}),
  summarizePricing: () => ({ trend: 8.41, low: 3.44, avg30: 8.12, reverseTrend: null, reverseLow: null, reverseAvg30: null }),
}));

const card = { cardId: 'sv03.5-006', setId: 'sv03.5', setName: '151', localId: '006', official: 165, name: 'Glurak-ex', score: 9, matches: [] } as RankedCandidate;
const show = (props: Partial<ComponentProps<typeof ScanStrip>> = {}) => {
  const onOpen = vi.fn();
  render(
    <ScanStrip
      best={card}
      confident
      lang="de"
      reverse={false}
      busyText={null}
      locked={false}
      unreadable={false}
      searched
      error={null}
      idleText="Halte eine Karte in den Rahmen"
      note={null}
      onOpen={onOpen}
      stackCount={0}
      {...props}
    />
  );
  return onOpen;
};

describe('Ergebniszeile unter der Kamera', () => {
  it('zeigt Karte und „ab“-Preis und öffnet sie beim Antippen', async () => {
    const onOpen = show();
    expect(screen.getByText('Erkannt')).toBeTruthy();
    expect(await screen.findByText(/3,44/)).toBeTruthy();
    expect(screen.getByText('ab')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Glurak-ex öffnen' }));
    expect(onOpen).toHaveBeenCalledWith(card);
  });

  it('gibt eine unsichere oder vorige Karte nicht als erkannt aus', () => {
    show({ confident: false });
    expect(screen.getByText('Bitte prüfen')).toBeTruthy();
    show({ unreadable: true });
    expect(screen.getByText(/noch die vorige Karte/)).toBeTruthy();
    expect(screen.queryByText('Erkannt')).toBeNull();
  });

  it('lässt sich nicht antippen, solange die neue Karte gesucht wird', () => {
    const onOpen = show({ locked: true, busyText: 'Katalog wird durchsucht …' });
    fireEvent.click(screen.getByRole('button', { name: 'Glurak-ex öffnen' }));
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('sagt ohne Treffer, was zu tun ist', () => {
    show({ best: undefined, searched: false });
    expect(screen.getByText('Halte eine Karte in den Rahmen')).toBeTruthy();
    show({ best: undefined });
    expect(screen.getByText('Karte nicht gefunden')).toBeTruthy();
    show({ best: undefined, error: 'Der Kartenkatalog ist gerade nicht erreichbar.' });
    expect(screen.getByText(/nicht erreichbar/)).toBeTruthy();
  });
});
