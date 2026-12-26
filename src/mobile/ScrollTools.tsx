import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUpIcon, FunnelIcon } from '@heroicons/react/24/outline';
import Overlay from '../components/common/Overlay';
import { primaryButtonClass } from '../utils/formStyles';
import { useSwipeDownToClose } from './useSwipe';

// Knöpfe am rechten Rand langer Listen (iPhone): zurück zum Anfang und Filter
// öffnen, ohne hochzuscrollen. Steht direkt vor der Liste – dorthin springt die
// Seite, wenn sich der Filter ändert.

/** Ab hier (px) sind Suche und Filter aus dem Bild. */
const SHOW_AFTER = 400;

const buttonClass =
  'relative flex h-12 w-12 items-center justify-center rounded-full bg-pokemon-blue text-white shadow-lg ring-1 ring-white/30 active:opacity-80';

interface ScrollToolsProps {
  /** Bedienelemente für Suche und Filter; ohne sie gibt es nur den Pfeil. */
  filters?: React.ReactNode;
  /** Ist gerade etwas eingegrenzt? Dann trägt der Knopf einen Punkt. */
  filtered?: boolean;
  /** Ändert sich mit jeder Filterwahl. */
  filterKey?: string;
  /** Was übrig bleibt, z. B. „12 Karten“. */
  result?: string;
}

const FilterSheet: React.FC<{ result?: string; onClose: () => void; children: React.ReactNode }> = ({ result, onClose, children }) => {
  const panel = useRef<HTMLDivElement>(null);
  useSwipeDownToClose(panel, onClose);
  return (
    <Overlay>
      <div className="fixed inset-0 z-40 flex items-end px-2" role="dialog" aria-modal="true" aria-label="Suche und Filter">
        <div className="absolute inset-0 bg-black/40" onClick={onClose} />
        <div ref={panel} className="relative w-full rounded-2xl bg-gray-100 p-4 pt-2 shadow-xl dark:bg-gray-900">
          <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-gray-300 dark:bg-gray-600" aria-hidden="true" />
          {children}
          <button type="button" onClick={onClose} className={`${primaryButtonClass} mt-4 min-h-[2.75rem] w-full justify-center`}>
            {result ? `${result} anzeigen` : 'Fertig'}
          </button>
        </div>
      </div>
    </Overlay>
  );
};

const ScrollTools: React.FC<ScrollToolsProps> = ({ filters, filtered = false, filterKey = '', result }) => {
  const anchor = useRef<HTMLSpanElement>(null);
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const main = () => anchor.current?.closest('main') ?? null;

  useEffect(() => {
    const el = main();
    if (!el) return;
    const onScroll = () => setScrolled(el.scrollTop > SHOW_AFTER);
    onScroll();
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, []);

  // Neue Auswahl: Treffer von vorn zeigen, sonst steht man mitten in der alten Position.
  const lastKey = useRef(filterKey);
  useEffect(() => {
    if (lastKey.current === filterKey) return;
    lastKey.current = filterKey;
    const el = main();
    if (!open || !el || !anchor.current) return;
    el.scrollTop += anchor.current.getBoundingClientRect().top - el.getBoundingClientRect().top - 8;
  }, [filterKey, open]);

  const toTop = () => {
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    main()?.scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' });
  };

  return (
    <>
      <span ref={anchor} className="block" aria-hidden="true" />
      {scrolled &&
        createPortal(
          // Über dem Inhalt, aber unter allen Fenstern (die beginnen bei z-10).
          <div className="fixed bottom-[calc(env(safe-area-inset-bottom)+62px)] right-3 z-[5] flex flex-col gap-3">
            <button type="button" aria-label="Zurück zum Anfang" onClick={toTop} className={buttonClass}>
              <ArrowUpIcon className="h-6 w-6" aria-hidden="true" />
            </button>
            {filters && (
              <button type="button" aria-label={filtered ? 'Suche und Filter, aktiv' : 'Suche und Filter'} onClick={() => setOpen(true)} className={buttonClass}>
                <FunnelIcon className="h-6 w-6" aria-hidden="true" />
                {filtered && <span className="absolute right-0 top-0 h-3.5 w-3.5 rounded-full border-2 border-white bg-pokemon-yellow" aria-hidden="true" />}
              </button>
            )}
          </div>,
          document.body
        )}
      {open && filters && (
        <FilterSheet result={result} onClose={() => setOpen(false)}>
          {filters}
        </FilterSheet>
      )}
    </>
  );
};

export default ScrollTools;
