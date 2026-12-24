// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { MergePlan } from '../../hooks/useCollectionSync';
import type { CollectionItem } from '../../types/models';
import { mergeCollections, type MergeSide } from '../../utils/mergeCollection';
import { addToStack } from '../../utils/scanStack';
import MergeDialog from './MergeDialog';

const side = (items: CollectionItem[]): MergeSide => ({ categories: [], items, wishlist: [], catalogOwned: {} });
const item: CollectionItem = { id: 'a', categoryId: 'c', values: { name: 'Glurak' }, createdAt: new Date(1), updatedAt: new Date(2) };
const stack = (quantity: number) =>
  addToStack([], { cardId: 'x', setId: 's', setName: 's', localId: '1', name: 'x', lang: 'de', variant: 'normal', quantity });

const show = (remote: CollectionItem[], stacks: MergePlan['stacks'] = []) => {
  const calls = { onMerge: vi.fn(), onReplace: vi.fn(), onClose: vi.fn() };
  const plan: MergePlan = {
    incoming: { data: { categories: [], items: remote }, exportedAt: null },
    result: mergeCollections(side([]), side(remote)),
    stacks,
  };
  render(<MergeDialog plan={plan} busy={false} {...calls} />);
  return calls;
};

describe('MergeDialog', () => {
  it('zeigt, was dazukommt, und gibt die Wahl für den Stapel weiter', () => {
    const { onMerge } = show([item], [{ id: 'sortStack', name: 'Sichten-Stapel', local: stack(2), remote: stack(3), suggested: 'append' }]);
    expect(screen.getByText('Glurak')).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Anhängen (dann 5 Karten)' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Sichten-Stapel im Kartenscanner'), { target: { value: 'keep' } });
    fireEvent.click(screen.getByRole('button', { name: 'Zusammenführen' }));
    expect(onMerge).toHaveBeenCalledWith({ sortStack: 'keep' });
  });

  it('sagt, wenn die Datei nichts ändert, und schließt mit Escape', () => {
    const { onClose, onMerge } = show([]);
    expect(screen.getByText(/bringt keine Änderungen/)).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(onClose).toHaveBeenCalledOnce();
    expect(onMerge).not.toHaveBeenCalled();
  });
});
