import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import ScrollTools from './ScrollTools';

const show = (tools: React.ReactElement) => {
  render(<main data-testid="main">{tools}</main>);
  const main = screen.getByTestId('main');
  main.scrollTo = vi.fn() as unknown as typeof main.scrollTo;
  const scroll = (top: number) => {
    main.scrollTop = top;
    fireEvent.scroll(main);
  };
  return { main, scroll };
};

describe('Knöpfe beim Scrollen', () => {
  it('erscheinen erst weiter unten und führen zum Anfang', () => {
    const { main, scroll } = show(<ScrollTools />);
    expect(screen.queryByRole('button')).toBeNull();
    scroll(900);
    fireEvent.click(screen.getByRole('button', { name: 'Zurück zum Anfang' }));
    expect(main.scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 0 }));
    expect(screen.queryByRole('button', { name: /Filter/ })).toBeNull();
    scroll(0);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('öffnen Suche und Filter und nennen die Trefferzahl', () => {
    const { scroll } = show(<ScrollTools filters={<input aria-label="Karte suchen" />} filtered result="12 Karten" />);
    scroll(900);
    fireEvent.click(screen.getByRole('button', { name: 'Suche und Filter, aktiv' }));
    expect(screen.getByLabelText('Karte suchen')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '12 Karten anzeigen' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
