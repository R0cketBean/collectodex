import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import MobileLayout from './MobileLayout';
import PageHeader from './PageHeader';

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

describe('Gemeinsamer Kopf', () => {
  it('zeigt Titel und Knöpfe der Seite neben der Suche und führt von Unterseiten zurück', () => {
    render(
      <MemoryRouter initialEntries={['/settings']}>
        <MobileLayout>
          <Routes>
            <Route path="/settings" element={<PageHeader title="Einstellungen" back="/mehr" />} />
            <Route path="/mehr" element={<PageHeader title="Mehr" actions={<button type="button">Aktion</button>} />} />
          </Routes>
        </MobileLayout>
      </MemoryRouter>
    );
    const header = within(screen.getByRole('banner'));
    expect(header.getByRole('heading', { level: 1 }).textContent).toBe('Einstellungen');
    expect(header.getByRole('button', { name: 'Sammlung durchsuchen' })).toBeTruthy();
    fireEvent.click(header.getByRole('button', { name: 'Zurück' }));
    expect(header.getByRole('heading', { level: 1 }).textContent).toBe('Mehr');
    expect(header.queryByRole('button', { name: 'Zurück' })).toBeNull();
    expect(header.getByRole('button', { name: 'Aktion' })).toBeTruthy();
  });
});
