import { useEffect, useRef, type RefObject } from 'react';

// Wischgesten der iPhone-App: Fenster nach unten wegziehen, Seite seitlich
// schließen. Die Tippereignisse hängen direkt am Element, weil React
// `touchmove` nur passiv anmeldet und das Mitscrollen dann nicht zu stoppen ist.

/** Ab dieser Strecke (px) schließt das Loslassen … */
const CLOSE_DISTANCE = 110;
/** … oder bei einem schnellen Wisch (px je ms) schon nach kurzer Strecke. */
const FLICK_SPEED = 0.6;
const FLICK_DISTANCE = 40;
const SIDEWAYS_DISTANCE = 80;
const SIDEWAYS_MAX_MS = 700;

/**
 * Fenster folgt dem Finger nach unten und schließt sich. Beginnt nur, wenn der
 * Inhalt ganz oben steht – sonst scrollt die Bewegung wie gewohnt zurück.
 * Mit `stay` federt das Fenster zurück und `onClose` entscheidet selbst, etwa
 * nach einer Rückfrage wegen ungespeicherter Eingaben.
 */
export const useSwipeDownToClose = (
  panel: RefObject<HTMLElement | null>,
  onClose: () => void,
  { enabled = true, stay = false, scroller }: { enabled?: boolean; stay?: boolean; scroller?: RefObject<HTMLElement | null> } = {}
) => {
  const close = useRef(onClose);
  const stays = useRef(stay);
  useEffect(() => {
    close.current = onClose;
    stays.current = stay;
  });

  useEffect(() => {
    const el = panel.current;
    if (!enabled || !el) return;
    let start: { x: number; y: number; at: number } | null = null;
    let dragging = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const settle = (transform: string) => {
      el.style.transition = 'transform 180ms ease-out';
      el.style.transform = transform;
    };
    const onStart = (e: TouchEvent) => {
      // Ein zweiter Finger bricht das Ziehen ab.
      if (dragging) settle('');
      dragging = false;
      const atTop = (scroller?.current?.scrollTop ?? 0) <= 0;
      start = e.touches.length === 1 && atTop ? { x: e.touches[0].clientX, y: e.touches[0].clientY, at: e.timeStamp } : null;
    };
    const onMove = (e: TouchEvent) => {
      if (!start) return;
      const dx = e.touches[0].clientX - start.x;
      const dy = e.touches[0].clientY - start.y;
      if (!dragging) {
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
        if (e.touches.length > 1 || dy <= Math.abs(dx)) {
          start = null;
          return;
        }
        dragging = true;
        el.style.transition = 'none';
      }
      if (e.cancelable) e.preventDefault();
      el.style.transform = `translateY(${Math.max(0, dy)}px)`;
    };
    const onEnd = (e: TouchEvent) => {
      if (!start || !dragging) return;
      const dy = e.changedTouches[0].clientY - start.y;
      const speed = dy / Math.max(1, e.timeStamp - start.at);
      start = null;
      dragging = false;
      if (e.type === 'touchend' && (dy > CLOSE_DISTANCE || (dy > FLICK_DISTANCE && speed > FLICK_SPEED))) {
        if (stays.current) {
          settle('');
          close.current();
          return;
        }
        settle('translateY(100vh)');
        timer = setTimeout(() => close.current(), 160);
      } else {
        settle('');
      }
    };

    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd);
    el.addEventListener('touchcancel', onEnd);
    return () => {
      clearTimeout(timer);
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onEnd);
    };
  }, [panel, scroller, enabled]);
};

/** Klarer seitlicher Wisch über den Seiteninhalt, egal in welche Richtung. */
export const useSwipeSideways = (content: RefObject<HTMLElement | null>, onSwipe: () => void, enabled = true) => {
  const swipe = useRef(onSwipe);
  useEffect(() => {
    swipe.current = onSwipe;
  });

  useEffect(() => {
    // Der ganze Inhaltsbereich zählt, auch neben und unter der Seite.
    const el = content.current?.closest<HTMLElement>('main') ?? content.current;
    if (!enabled || !el) return;
    let start: { x: number; y: number; at: number } | null = null;
    const onStart = (e: TouchEvent) => {
      const field = e.target instanceof Element && e.target.closest('input, select, textarea');
      start = e.touches.length === 1 && !field ? { x: e.touches[0].clientX, y: e.touches[0].clientY, at: e.timeStamp } : null;
    };
    const onEnd = (e: TouchEvent) => {
      if (!start) return;
      const dx = Math.abs(e.changedTouches[0].clientX - start.x);
      const dy = Math.abs(e.changedTouches[0].clientY - start.y);
      const quick = e.timeStamp - start.at < SIDEWAYS_MAX_MS;
      start = null;
      if (quick && dx > SIDEWAYS_DISTANCE && dx > 2 * dy) swipe.current();
    };
    const onCancel = () => {
      start = null;
    };
    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchend', onEnd);
    el.addEventListener('touchcancel', onCancel);
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onCancel);
    };
  }, [content, enabled]);
};
