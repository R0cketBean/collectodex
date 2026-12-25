// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ChunkedList from './ChunkedList';

type Entry = Pick<IntersectionObserverEntry, 'target' | 'isIntersecting' | 'boundingClientRect'>;

const items = Array.from({ length: 100 }, (_, i) => i);
const list = (values: number[]) => <ChunkedList items={values} rowHeight={50} renderItem={(i) => <li key={i}>Karte {i}</li>} />;
const chunk = (index: number) => document.querySelector<HTMLElement>(`[data-chunk="${index}"]`)!;

const fakeObserver = () => {
  let report: (entries: Entry[]) => void = () => undefined;
  const observed = new Set<Element>();
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(callback: (entries: Entry[]) => void) {
        report = callback;
      }
      observe = (node: Element) => observed.add(node);
      unobserve = (node: Element) => observed.delete(node);
      disconnect = () => observed.clear();
    }
  );
  const move = (index: number, isIntersecting: boolean, height = 0) =>
    act(() => report([{ target: chunk(index), isIntersecting, boundingClientRect: { height } as DOMRect }]));
  return { observed, move };
};

describe('Lange Liste in Blöcken', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('baut nur Blöcke in der Nähe auf und hält sonst ihre Höhe frei', () => {
    const { observed, move } = fakeObserver();
    render(list(items));
    expect(observed.size).toBe(9);
    expect(screen.getAllByRole('listitem')).toHaveLength(12);
    expect(chunk(8).style.height).toBe('200px');

    move(8, true);
    expect(screen.getByText('Karte 99')).toBeInTheDocument();
    move(0, false, 720);
    expect(screen.queryByText('Karte 0')).toBeNull();
    expect(chunk(0).style.height).toBe('720px');
    // Noch nie aufgebaute Blöcke rechnen mit der gemessenen Zeilenhöhe.
    expect(chunk(4).style.height).toBe('720px');
    move(0, true);
    expect(screen.getByText('Karte 0')).toBeInTheDocument();
  });

  it('zeigt nach dem Filtern die neuen Einträge und beobachtet neue Blöcke', () => {
    const { observed } = fakeObserver();
    const { rerender } = render(list(items));
    rerender(list([97, 98]));
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Karte 97', 'Karte 98']);
    expect(observed.size).toBe(1);
    rerender(list(items));
    expect(observed.size).toBe(9);
  });

  it('zeigt ohne Beobachter alles', () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    render(list(items));
    expect(screen.getAllByRole('listitem')).toHaveLength(100);
  });
});
