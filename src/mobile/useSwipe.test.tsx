import { useRef } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSwipeDownToClose, useSwipeSideways } from './useSwipe';

const swipe = (el: Element, from: [number, number], to: [number, number]) => {
  const at = ([clientX, clientY]: [number, number]) => [{ clientX, clientY }];
  fireEvent.touchStart(el, { touches: at(from) });
  fireEvent.touchMove(el, { touches: at([(from[0] + to[0]) / 2, (from[1] + to[1]) / 2]) });
  fireEvent.touchMove(el, { touches: at(to) });
  fireEvent.touchEnd(el, { touches: [], changedTouches: at(to) });
  act(() => void vi.advanceTimersByTime(300));
};

describe('Wischgesten', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  const Sheet = ({ onClose, enabled, stay }: { onClose: () => void; enabled?: boolean; stay?: boolean }) => {
    const panel = useRef<HTMLDivElement>(null);
    const scroller = useRef<HTMLDivElement>(null);
    useSwipeDownToClose(panel, onClose, { enabled, stay, scroller });
    return <div ref={panel}><div ref={scroller} data-testid="inhalt">Karte</div></div>;
  };

  it('schließt die Karte beim Wischen nach unten, nicht nach oben oder zur Seite', () => {
    const close = vi.fn();
    render(<Sheet onClose={close} />);
    const el = screen.getByTestId('inhalt');
    swipe(el, [100, 300], [100, 100]);
    swipe(el, [50, 100], [300, 130]);
    expect(close).not.toHaveBeenCalled();
    swipe(el, [100, 100], [110, 300]);
    expect(close).toHaveBeenCalledOnce();
  });

  it('scrollt weiter, solange der Inhalt nicht ganz oben steht', () => {
    const close = vi.fn();
    render(<Sheet onClose={close} />);
    const el = screen.getByTestId('inhalt');
    el.scrollTop = 200;
    swipe(el, [100, 100], [100, 400]);
    expect(close).not.toHaveBeenCalled();
  });

  it('federt mit „stay“ zurück und überlässt das Schließen dem Aufrufer', () => {
    const close = vi.fn();
    render(<Sheet onClose={close} stay />);
    const el = screen.getByTestId('inhalt');
    swipe(el, [100, 100], [100, 400]);
    expect(close).toHaveBeenCalledOnce();
    expect(el.parentElement?.style.transform).toBe('');
  });

  it('bricht beim zweiten Finger ab', () => {
    const close = vi.fn();
    render(<Sheet onClose={close} />);
    const el = screen.getByTestId('inhalt');
    fireEvent.touchStart(el, { touches: [{ clientX: 100, clientY: 100 }] });
    fireEvent.touchMove(el, { touches: [{ clientX: 100, clientY: 300 }] });
    fireEvent.touchStart(el, { touches: [{ clientX: 100, clientY: 300 }, { clientX: 200, clientY: 300 }] });
    fireEvent.touchEnd(el, { touches: [], changedTouches: [{ clientX: 100, clientY: 300 }] });
    act(() => void vi.advanceTimersByTime(300));
    expect(close).not.toHaveBeenCalled();
    expect(el.parentElement?.style.transform).toBe('');
  });

  it('bleibt am Desktop ohne Wirkung', () => {
    const close = vi.fn();
    render(<Sheet onClose={close} enabled={false} />);
    swipe(screen.getByTestId('inhalt'), [100, 100], [100, 400]);
    expect(close).not.toHaveBeenCalled();
  });

  it('schließt das Set beim seitlichen Wischen, nicht beim Scrollen oder im Suchfeld', () => {
    const back = vi.fn();
    const Page = () => {
      const ref = useRef<HTMLDivElement>(null);
      useSwipeSideways(ref, back);
      return <main><div ref={ref}>Set<input aria-label="Suche" /></div></main>;
    };
    render(<Page />);
    const el = screen.getByText('Set');
    swipe(el, [200, 100], [150, 500]);
    swipe(el, [200, 100], [80, 200]);
    swipe(screen.getByLabelText('Suche'), [250, 100], [50, 100]);
    expect(back).not.toHaveBeenCalled();
    swipe(el, [250, 100], [100, 110]);
    swipe(el, [20, 100], [200, 110]);
    expect(back).toHaveBeenCalledTimes(2);
  });
});
