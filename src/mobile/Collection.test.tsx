import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_CATEGORIES } from '../types/models';
import CategoryRedirect from './CategoryRedirect';
import Collection from './Collection';
import Home from './Home';

const data = vi.hoisted(() => ({
  items: [] as unknown[],
  categories: [] as unknown[],
  deleteItem: vi.fn(),
  notify: vi.fn(),
}));
vi.mock('../context/CollectionContext', () => {
  const calculateItemValue = (i: { values: Record<string, number> }) => ({
    totalValue: i.values.quantity * i.values.currentValue,
    totalCost: i.values.quantity * i.values.purchasePrice,
  });
  const actions = { calculateItemValue, deleteItem: data.deleteItem, addItem: vi.fn(), updateItem: vi.fn(), setItems: vi.fn() };
  return {
    useItemsData: () => data.items,
    useCategoriesData: () => data.categories,
    useCollectionActions: () => actions,
    useDerived: () => ({ summary: { totalValue: 60, totalCost: 50, profitLoss: 10, totalItems: 3, categorySummaries: {} }, valueHistory: [], isInitialized: true }),
  };
});
vi.mock('../context/FeedbackContext', () => ({ useFeedback: () => ({ notify: data.notify }) }));
vi.mock('../hooks/useWishlist', () => ({ useWishlist: () => [] }));

const entry = (id: string, categoryId: string, name: string, currentValue: number, quantity = 1) => ({
  id, categoryId, values: { name, quantity, purchasePrice: 1, currentValue }, createdAt: new Date(), updatedAt: new Date(),
});
const show = (page: React.ReactElement, path = '/') => render(<MemoryRouter initialEntries={[path]}>{page}</MemoryRouter>);
const names = () => screen.queryAllByRole('listitem').map((li) => li.textContent);

describe('Sammlung am iPhone', () => {
  beforeEach(() => {
    data.categories = DEFAULT_CATEGORIES;
    data.items = [entry('a', 'singles', 'Tannza', 2, 2), entry('b', 'singles', 'Glurak', 40), entry('c', 'sealed', 'Display', 16)];
    vi.clearAllMocks();
  });

  it('zeigt alles nach Wert und wechselt Ansicht, Sortierung und Suche', () => {
    show(<Collection />);
    expect(names().map((n) => n?.match(/Tannza|Glurak|Display/)?.[0])).toEqual(['Glurak', 'Display', 'Tannza']);
    fireEvent.click(screen.getByRole('button', { name: /^Doppelte/ }));
    expect(names()).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: /^Alle/ }));
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'glu' } });
    expect(names()).toHaveLength(1);
  });

  it('übernimmt Ansicht aus der Adresse und fällt bei Unbekanntem auf „Alle“ zurück', () => {
    show(<Collection />, '/sammlung?ansicht=sealed');
    expect(names()).toHaveLength(1);
    show(<Collection />, '/sammlung?ansicht=gibtsnicht');
    expect(names()).toHaveLength(1 + 3);
  });

  it('öffnet einen Eintrag und löscht ihn mit Rückgängig', () => {
    show(<Collection />);
    fireEvent.click(screen.getByText('Glurak'));
    fireEvent.click(screen.getByRole('button', { name: 'Löschen' }));
    expect(data.deleteItem).toHaveBeenCalledWith('b');
    expect(data.notify).toHaveBeenCalledWith('„Glurak“ gelöscht', expect.objectContaining({ undo: expect.any(Function) }));
  });

  it('führt vom Eintrag zur hinterlegten Cardmarket-Seite, ohne Link zur Suche', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const url = 'https://www.cardmarket.com/de/Pokemon/Products?idProduct=1&language=3';
    data.items = [{ ...entry('a', 'singles', 'Tannza', 2), links: { product: url } }, entry('b', 'singles', 'Glurak', 40)];
    show(<Collection />);
    fireEvent.click(screen.getByText('Tannza'));
    fireEvent.click(screen.getByRole('button', { name: 'Auf Cardmarket öffnen' }));
    expect(open.mock.calls[0][0]).toBe(url);
    fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }));
    fireEvent.click(screen.getByText('Glurak'));
    fireEvent.click(screen.getByRole('button', { name: 'Auf Cardmarket suchen' }));
    expect(open.mock.calls[1][0]).toContain('searchString=Glurak');
    open.mockRestore();
  });

  it('Sprung aus Suche oder Katalog landet in der Sammlung und öffnet den Eintrag', () => {
    show(
      <Routes>
        <Route path="/category/:categoryId" element={<CategoryRedirect />} />
        <Route path="/sammlung" element={<Collection />} />
      </Routes>,
      '/category/singles?highlight=b'
    );
    expect(names()).toHaveLength(2);
    expect(screen.getByDisplayValue('Glurak')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }));
    expect(screen.queryByDisplayValue('Glurak')).toBeNull();
  });

  it('Startseite: Wert und wertvollste Einträge', () => {
    show(<Home />);
    expect(screen.getByText(/60,00/)).toBeTruthy();
    expect(names()[0]).toContain('Glurak');
  });
});
