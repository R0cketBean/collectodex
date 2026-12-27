import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FeedbackProvider } from '../../context/FeedbackContext';
import { DEFAULT_CATEGORIES, type CollectionItem } from '../../types/models';
import { FRONT_IMAGE_KEY } from '../../utils/itemImages';
import ItemModal from './ItemModal';

const env = vi.hoisted(() => ({ mobile: true, items: [] as unknown[] }));
vi.mock('../../utils/platform', async (original) => ({ ...(await original<object>()), isMobileApp: () => env.mobile }));
vi.mock('../../context/CollectionContext', () => {
  const actions = { addImageToItem: vi.fn(), removeImageFromItem: vi.fn(), addLinkToItem: vi.fn(), removeLinkFromItem: vi.fn() };
  return { useItemsData: () => env.items, useCollectionActions: () => actions };
});

const sealed = DEFAULT_CATEGORIES.find((c) => c.id === 'sealed')!;
const item = {
  id: 's', categoryId: 'sealed', values: { name: 'Display 151', quantity: 1, purchasePrice: 100, currentValue: 120 },
  images: { [FRONT_IMAGE_KEY]: 'data:image/png;base64,AAAA' }, createdAt: new Date(), updatedAt: new Date(),
} as unknown as CollectionItem;

const swipeDown = (el: Element) => {
  fireEvent.touchStart(el, { touches: [{ clientX: 100, clientY: 100 }] });
  fireEvent.touchMove(el, { touches: [{ clientX: 100, clientY: 250 }] });
  fireEvent.touchMove(el, { touches: [{ clientX: 100, clientY: 400 }] });
  fireEvent.touchEnd(el, { touches: [], changedTouches: [{ clientX: 100, clientY: 400 }] });
  act(() => void vi.advanceTimersByTime(300));
};
const answer = async (name: string) => {
  const button = screen.getByRole('alertdialog').querySelectorAll('button');
  const target = [...button].find((b) => b.textContent === name)!;
  await act(async () => {
    fireEvent.mouseDown(target);
    fireEvent.click(target);
  });
};

describe('Eintrag schließen', () => {
  const close = vi.fn();
  const open = () => {
    render(<FeedbackProvider><ItemModal category={sealed} item={item} onSave={() => 's'} onCancel={close} /></FeedbackProvider>);
    act(() => void vi.advanceTimersByTime(300));
    return screen.getByText('Eintrag bearbeiten');
  };
  beforeEach(() => {
    vi.useFakeTimers();
    env.mobile = true;
    env.items = [item];
    close.mockClear();
  });
  afterEach(() => void vi.useRealTimers());

  it('geht am iPhone mit Wischen nach unten, auch bei Sealed', () => {
    swipeDown(open());
    expect(close).toHaveBeenCalledOnce();
  });

  it('hat am Desktop keine Wischgeste', () => {
    env.mobile = false;
    swipeDown(open());
    expect(close).not.toHaveBeenCalled();
  });

  it('fragt bei ungespeicherten Eingaben nach', async () => {
    const title = open();
    fireEvent.change(screen.getByDisplayValue('Display 151'), { target: { value: 'Display 151 neu' } });
    swipeDown(title);
    await answer('Abbrechen');
    expect(close).not.toHaveBeenCalled();
    expect(screen.getByDisplayValue('Display 151 neu')).toBeInTheDocument();
    fireEvent.mouseDown(document.body);
    await answer('Verwerfen');
    expect(close).toHaveBeenCalledOnce();
  });

  it('schließt in der Bildansicht nur das Bild', () => {
    open();
    fireEvent.click(screen.getByAltText('Vorderseite'));
    const viewer = screen.getByRole('dialog', { name: 'Bildansicht' });
    fireEvent.mouseDown(viewer);
    swipeDown(viewer);
    expect(screen.queryByRole('dialog', { name: 'Bildansicht' })).toBeNull();
    expect(close).not.toHaveBeenCalled();
  });
});
