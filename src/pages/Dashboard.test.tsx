import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_CATEGORIES } from '../types/models';
import Dashboard from './Dashboard';

const data = vi.hoisted(() => ({ items: [] as unknown[], categories: [] as unknown[] }));
vi.mock('../context/CollectionContext', () => {
  const actions = {
    calculateItemValue: (i: { values: Record<string, number> }) => ({ profitLoss: i.values.currentValue - i.values.purchasePrice }),
  };
  return {
    useItemsData: () => data.items,
    useCategoriesData: () => data.categories,
    useCollectionActions: () => actions,
    useDerived: () => ({ summary: { totalValue: 0, totalCost: 0, profitLoss: 0, totalItems: 0, categorySummaries: {} }, valueHistory: [] }),
  };
});
vi.mock('../components/dashboard/GettingStarted', () => ({ default: () => null }));
vi.mock('../components/dashboard/DashboardCharts', () => ({ ValueDistributionChart: () => null, ValueHistoryChart: () => null }));

const entry = (id: string, name: string, currentValue: number, images?: Record<string, string>) => ({
  id, categoryId: 'singles', values: { name, purchasePrice: 1, currentValue }, images, createdAt: new Date(), updatedAt: new Date(),
});
const row = (name: string) => within(screen.getByText(name).closest('li') as HTMLElement);
const picture = (name: string) => screen.getByText(name).closest('li')?.querySelector('img') ?? null;

describe('Top-Performer', () => {
  beforeEach(() => {
    data.categories = DEFAULT_CATEGORIES;
    data.items = [entry('a', 'Glurak', 40, { front: 'https://bild.test/glurak.png' }), entry('b', 'Tannza', 20)];
  });

  it('zeigt das Bild des Eintrags statt des Kategorie-Zeichens', async () => {
    render(<MemoryRouter><Dashboard /></MemoryRouter>);
    expect(await screen.findByText('Glurak')).toBeTruthy();
    expect(picture('Glurak')?.getAttribute('src')).toBe('https://bild.test/glurak.png');
    expect(row('Glurak').getByRole('link').querySelector('svg')).toBeNull();
  });

  it('zeigt ohne Bild und bei kaputtem Bild das Kategorie-Zeichen', () => {
    render(<MemoryRouter><Dashboard /></MemoryRouter>);
    expect(picture('Tannza')).toBeNull();
    expect(row('Tannza').getByRole('link').querySelector('svg')).toBeTruthy();
    fireEvent.error(picture('Glurak') as HTMLImageElement);
    expect(picture('Glurak')).toBeNull();
    expect(row('Glurak').getByRole('link').querySelector('svg')).toBeTruthy();
  });
});
