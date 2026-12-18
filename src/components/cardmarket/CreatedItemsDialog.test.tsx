import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import CreatedItemsDialog from './CreatedItemsDialog';
import type { CollectionItem } from '../../types/models';

const item = (id: string, name: string, categoryId = 'singles'): CollectionItem => ({
  id,
  categoryId,
  values: { name },
  createdAt: new Date('2026-12-18'),
  updatedAt: new Date('2026-12-18'),
});
const categories = [
  { id: 'singles', name: 'Einzelkarten' },
  { id: 'sealed', name: 'Sealed Produkte' },
];

describe('CreatedItemsDialog', () => {
  it('fragt bei einem neuen Artikel nach Wechseln oder Bearbeiten', () => {
    const onOpen = vi.fn();
    const onClose = vi.fn();
    const glurak = item('i1', 'Glurak ex');
    render(<CreatedItemsDialog items={[glurak]} categories={categories} onOpen={onOpen} onClose={onClose} />);

    expect(screen.getByRole('dialog', { name: '„Glurak ex“ neu angelegt' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Bearbeiten' }));
    expect(onOpen).toHaveBeenLastCalledWith(glurak, true);
    fireEvent.click(screen.getByRole('button', { name: 'Zum Artikel' }));
    expect(onOpen).toHaveBeenLastCalledWith(glurak, false);
    fireEvent.click(screen.getByRole('button', { name: 'Hier bleiben' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('listet mehrere neue Artikel mit Kategorie und eigenem Bearbeiten-Knopf', () => {
    const onOpen = vi.fn();
    const box = item('i2', 'Top-Trainer-Box', 'sealed');
    render(
      <CreatedItemsDialog items={[item('i1', 'Glurak ex'), box]} categories={categories} onOpen={onOpen} onClose={vi.fn()} />
    );

    expect(screen.getByRole('dialog', { name: '2 Artikel neu angelegt' })).toBeTruthy();
    expect(screen.getByText('Sealed Produkte')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Zum Artikel' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Top-Trainer-Box bearbeiten' }));
    expect(onOpen).toHaveBeenCalledWith(box, true);
  });

  it('schließt mit Escape', () => {
    const onClose = vi.fn();
    render(<CreatedItemsDialog items={[item('i1', 'Glurak ex')]} categories={categories} onOpen={vi.fn()} onClose={onClose} />);
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });
});
