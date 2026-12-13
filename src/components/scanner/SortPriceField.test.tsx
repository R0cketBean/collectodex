// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { StackEntry } from '../../utils/scanStack';
import SortPriceField from './SortPriceField';

const entry: StackEntry = {
  key: 'de:xy1-85:normal',
  cardId: 'xy1-85',
  setId: 'xy1',
  setName: 'XY',
  localId: '85',
  name: 'Durengard',
  lang: 'de',
  variant: 'normal',
  quantity: 1,
  price: { trend: 0.45, low: 0.02, avg30: 0.58, reverseTrend: null, reverseLow: null, idProduct: 1 },
};

const edit = (e: StackEntry = entry) => {
  const onOwnPrice = vi.fn();
  render(<SortPriceField entry={e} basis="avg30" onOwnPrice={onOwnPrice} />);
  fireEvent.click(screen.getByRole('button'));
  return { onOwnPrice, input: screen.getByRole('textbox') };
};

describe('SortPriceField', () => {
  it('zeigt den Schnitt und darunter „ab“', () => {
    render(<SortPriceField entry={entry} basis="avg30" onOwnPrice={vi.fn()} />);
    expect(screen.getByRole('button').textContent).toMatch(/0,58.*ab 0,02/);
  });

  it('zeigt bei der Einstellung „ab“ das Angebot groß und den Schnitt darunter', () => {
    render(<SortPriceField entry={entry} basis="low" onOwnPrice={vi.fn()} />);
    expect(screen.getByRole('button').textContent).toMatch(/0,02.*Ø 0,58/);
  });

  it('übernimmt einen eigenen Preis mit Enter', () => {
    const { onOwnPrice, input } = edit();
    fireEvent.change(input, { target: { value: '1,50' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onOwnPrice).toHaveBeenCalledExactlyOnceWith(entry.key, 1.5);
  });

  it('ändert nichts bei Esc, unverändertem oder unlesbarem Text', () => {
    for (const [value, key] of [['1,50', 'Escape'], ['0,58', 'Enter'], ['abc', 'Enter']]) {
      const { onOwnPrice, input } = edit();
      fireEvent.change(input, { target: { value } });
      fireEvent.keyDown(input, { key });
      expect(onOwnPrice).not.toHaveBeenCalled();
      document.body.innerHTML = '';
    }
  });

  it('leer gelassen gilt wieder der Schnitt', () => {
    const { onOwnPrice, input } = edit({ ...entry, ownPrice: 2 });
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onOwnPrice).toHaveBeenCalledExactlyOnceWith(entry.key, null);
  });
});
