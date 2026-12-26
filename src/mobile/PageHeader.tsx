import React, { createContext, useContext } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { ChevronLeftIcon } from '@heroicons/react/24/outline';

// Gemeinsamer Kopf aller iPhone-Seiten: Jede Seite sagt, was darin steht, der
// Rahmen (MobileLayout) stellt das blaue Band und die Suche. So sieht er
// überall gleich aus und bleibt beim Scrollen stehen.

export const HeaderSlot = createContext<HTMLElement | null>(null);

/** Farbe des Bandes; die Startseite führt sie unter dem Kopf weiter. */
export const headerColor = 'bg-pokemon-blue dark:bg-[#0b2260]';

/** Runder Knopf im Kopf. */
export const headerButtonClass =
  'relative flex h-10 min-w-[2.5rem] flex-shrink-0 items-center justify-center gap-1 rounded-full bg-white/20 text-sm font-semibold tabular-nums text-white active:bg-white/40';

/** Blasses Kartenmotiv; sitzt halb über, halb unter der Unterkante des Kopfes. */
export const headerMarkClass = 'pointer-events-none absolute right-16 h-48 rotate-12 text-white opacity-10';

/** Die Karte aus dem App-Symbol. */
export const CardMark: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 28 36" fill="none" stroke="currentColor" strokeWidth="2" className={className} aria-hidden="true">
    <rect x="1" y="1" width="26" height="34" rx="3" />
    <circle cx="14" cy="14" r="7" />
    <path d="M7 14h14" />
    <circle cx="14" cy="14" r="2" fill="currentColor" stroke="none" />
  </svg>
);

interface PageHeaderProps {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  /** Unterseite: Ziel des Zurück-Pfeils, falls es keinen Verlauf gibt. */
  back?: string;
  /** Knöpfe der Seite, links neben der Suche. */
  actions?: React.ReactNode;
}

/** Eine Ebene zurück: im Verlauf, ohne Verlauf (Start auf der Unterseite) zu `back`. */
export const useGoBack = (back: string) => {
  const navigate = useNavigate();
  const { key } = useLocation();
  return () => (key === 'default' ? navigate(back, { replace: true }) : navigate(-1));
};

const PageHeader: React.FC<PageHeaderProps> = ({ title, subtitle, back, actions }) => {
  const slot = useContext(HeaderSlot);
  const goBack = useGoBack(back ?? '/');
  const content = (
    <>
      {back && (
        <button
          type="button"
          aria-label="Zurück"
          onClick={goBack}
          className={headerButtonClass}
        >
          <ChevronLeftIcon className="h-6 w-6" aria-hidden="true" />
        </button>
      )}
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-xl font-bold leading-tight">{title}</h1>
        {subtitle && <p className="truncate text-xs text-blue-100">{subtitle}</p>}
      </div>
      {actions}
    </>
  );
  return slot ? createPortal(content, slot) : content;
};

export default PageHeader;
