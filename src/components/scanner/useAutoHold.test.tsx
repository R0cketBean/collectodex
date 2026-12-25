import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAutoHold } from './useAutoHold';

const mobile = vi.hoisted(() => ({ on: true }));
vi.mock('../../utils/platform', () => ({ isMobileApp: () => mobile.on }));

let see: (ratio: number) => void;

describe('Automatik anhalten', () => {
  let now = 10_000;
  beforeEach(() => {
    mobile.on = true;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(callback: (entries: { intersectionRatio: number }[]) => void) {
          see = (ratio) => callback([{ intersectionRatio: ratio }]);
        }
        observe() {}
        disconnect() {}
      }
    );
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
  const start = () => renderHook(() => useAutoHold({ current: document.createElement('div') })).result.current;

  it('wartet, solange die Kamera weggescrollt ist', () => {
    const onHold = start();
    expect(onHold()).toBe(false);
    act(() => see(0.3));
    expect(onHold()).toBe(true);
    act(() => see(0.8));
    expect(onHold()).toBe(false);
  });

  it('wartet beim Scrollen und kurz danach', () => {
    const onHold = start();
    const area = document.body.appendChild(document.createElement('main'));
    area.dispatchEvent(new Event('scroll'));
    expect(onHold()).toBe(true);
    now += 2000;
    expect(onHold()).toBe(false);
    area.remove();
  });

  it('greift am Desktop nicht ein', () => {
    mobile.on = false;
    const onHold = start();
    document.dispatchEvent(new Event('scroll'));
    expect(onHold()).toBe(false);
  });
});
