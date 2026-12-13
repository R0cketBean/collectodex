// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_CATALOG_SETTINGS, type CatalogSettings } from '../../utils/catalogSettings';
import type { StackEntry } from '../../utils/scanStack';
import StackCardmarketLink from './StackCardmarketLink';

const mocks = vi.hoisted(() => ({ open: vi.fn(), settings: {} as unknown }));
vi.mock('../../utils/openExternal', () => ({ openExternal: mocks.open }));
vi.mock('../../hooks/useCatalogSettings', () => ({ useCatalogSettings: () => mocks.settings }));

const entry: Pick<StackEntry, 'name' | 'lang' | 'variant' | 'price'> = {
  name: 'Palkia',
  lang: 'de',
  variant: 'normal',
  price: { trend: 0.1, low: 0.02, avg30: 0.18, reverseTrend: null, reverseLow: null, idProduct: 740000 },
};

const opened = (e = entry, settings: Partial<CatalogSettings> = {}) => {
  mocks.settings = { ...DEFAULT_CATALOG_SETTINGS, ...settings };
  render(<StackCardmarketLink entry={e} />);
  fireEvent.click(screen.getByRole('button', { name: 'Palkia auf Cardmarket öffnen' }));
  return new URL(mocks.open.mock.calls[0][0]);
};

beforeEach(() => mocks.open.mockClear());

describe('StackCardmarketLink', () => {
  it('öffnet das Produkt mit Verkäuferland und Zustand aus den Einstellungen', () => {
    const params = opened(entry, { sellerCountry: 'de', minCondition: 'ex' }).searchParams;
    expect(Object.fromEntries(params)).toEqual({ idProduct: '740000', sellerCountry: '7', language: '3', minCondition: '3' });
  });

  it('filtert deutsche Karten auch bei „alle Sprachen“ nach Deutsch, japanische nach Japanisch', () => {
    const all = { sellerCountry: 'all', minCondition: 'all', language: 'all' } as Partial<CatalogSettings>;
    expect(opened(entry, all).searchParams.get('language')).toBe('3');
    mocks.open.mockClear();
    document.body.innerHTML = '';
    const ja = opened({ ...entry, lang: 'ja' }, all).searchParams;
    expect(ja.get('language')).toBe('7');
    expect(ja.has('sellerCountry')).toBe(false);
    expect(ja.has('minCondition')).toBe(false);
  });

  it('zeigt bei Reverse Holo nur solche Angebote', () => {
    expect(opened({ ...entry, variant: 'reverse' }).searchParams.get('isReverseHolo')).toBe('Y');
  });

  it('sucht nach dem Namen, solange die Produktnummer fehlt', () => {
    expect(opened({ ...entry, price: undefined }).searchParams.get('searchString')).toBe('Palkia');
  });

  it('weist auf einen unsicheren Preis hin', () => {
    mocks.settings = DEFAULT_CATALOG_SETTINGS;
    render(<StackCardmarketLink entry={entry} unsure />);
    expect(screen.getByRole('button', { name: 'Palkia: Preis auf Cardmarket nachsehen' })).toBeTruthy();
  });
});
