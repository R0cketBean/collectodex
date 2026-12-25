import { useCallback, useEffect, useRef, type RefObject } from 'react';
import { isMobileApp } from '../../utils/platform';

/** Weniger als dieser Anteil des Kamerabilds sichtbar: Es wird gerade etwas anderes getan. */
const MIN_VISIBLE = 0.6;
/** So lange nach dem letzten Scrollen nicht von selbst auslösen. */
const SCROLL_REST_MS = 1500;

/**
 * iPhone: Kamera und Ergebnis liegen untereinander. Wer scrollt oder unten
 * etwas bearbeitet, will nicht, dass die Kamera nebenher weiterscannt und das
 * Ergebnis austauscht. Am Desktop steht beides nebeneinander, dort gilt das nicht.
 */
export const useAutoHold = (camera: RefObject<HTMLElement | null>): (() => boolean) => {
  const visible = useRef(true);
  const lastScroll = useRef(-Infinity);

  useEffect(() => {
    if (!isMobileApp() || !camera.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        visible.current = entries[entries.length - 1].intersectionRatio >= MIN_VISIBLE;
      },
      { threshold: [0, MIN_VISIBLE, 1] }
    );
    observer.observe(camera.current);
    // Gescrollt wird der Inhaltsbereich, und Scroll-Ereignisse steigen nicht auf.
    const onScroll = () => {
      lastScroll.current = performance.now();
    };
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => {
      observer.disconnect();
      document.removeEventListener('scroll', onScroll, { capture: true });
    };
  }, [camera]);

  return useCallback(() => !visible.current || performance.now() - lastScroll.current < SCROLL_REST_MS, []);
};
