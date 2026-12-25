import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import MobileLayout from './MobileLayout';

vi.mock('../components/common/GlobalSearch', () => ({ default: () => null }));

// jsdom kennt scrollTo an Elementen nicht.
Element.prototype.scrollTo = vi.fn() as unknown as typeof Element.prototype.scrollTo;

const activeAt = (path: string) => {
  const { unmount } = render(
    <MemoryRouter initialEntries={[path]}>
      <MobileLayout>Inhalt</MobileLayout>
    </MemoryRouter>
  );
  const active = screen.getAllByRole('link').filter((l) => l.getAttribute('aria-current') === 'page');
  const names = active.map((l) => l.textContent);
  unmount();
  return names;
};

describe('Untere Leiste', () => {
  it('markiert je Seite genau einen Punkt', () => {
    expect(activeAt('/')).toEqual(['Start']);
    expect(activeAt('/statistik')).toEqual(['Start']);
    expect(activeAt('/sammlung')).toEqual(['Sammlung']);
    expect(activeAt('/category/singles')).toEqual(['Sammlung']);
    expect(activeAt('/katalog/de/sv01')).toEqual(['Katalog']);
    expect(activeAt('/scanner')).toEqual(['Scanner']);
    expect(activeAt('/wunschliste')).toEqual(['Sammlung']);
    expect(activeAt('/settings')).toEqual(['Mehr']);
  });
});
