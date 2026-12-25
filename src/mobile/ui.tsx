import React, { useEffect, useRef } from 'react';
import { PhotoIcon } from '@heroicons/react/24/outline';
import Thumbnail from '../components/common/Thumbnail';
import { formatEur, formatSignedEur } from '../utils/format';
import { formatPercent, roi } from '../utils/statistics';
import type { CollectionRow } from './collectionRows';

// Gemeinsame Bausteine der iPhone-Seiten.

export const panelClass = 'rounded-2xl bg-white shadow-sm dark:bg-gray-800';

export const profitClass = (v: number) => (v >= 0 ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400');

/** Gewinn oder Verlust mit Prozent, z. B. „+12,00 € (+8,0 %)“. */
export const Profit: React.FC<{ value: number; cost: number; className?: string }> = ({ value, cost, className = '' }) => {
  const share = roi(cost, value);
  return (
    <span className={`tabular-nums ${profitClass(value - cost)} ${className}`}>
      {formatSignedEur(value - cost)}
      {share !== null && ` (${formatPercent(share)})`}
    </span>
  );
};

export const SectionTitle: React.FC<{ children: React.ReactNode; action?: React.ReactNode }> = ({ children, action }) => (
  <div className="mb-2 mt-6 flex min-h-[2.75rem] items-center justify-between px-1">
    <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">{children}</h2>
    {action}
  </div>
);

/** Auswahl als Reihe von Knöpfen, seitlich verschiebbar. */
export const Chips: React.FC<{
  label: string;
  value: string;
  options: { id: string; label: string; count?: number }[];
  onChange: (id: string) => void;
}> = ({ label, value, options, onChange }) => {
  const group = useRef<HTMLDivElement>(null);
  // Gewählten Knopf ins Bild holen, z. B. nach dem Sprung von der Startseite zu „Doppelte“.
  useEffect(() => {
    const box = group.current;
    const active = box?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (box && active) box.scrollLeft = active.offsetLeft - (box.clientWidth - active.offsetWidth) / 2;
  }, [value]);
  return (
  <div ref={group} role="group" aria-label={label} className="relative -mx-4 flex gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
    {options.map((o) => (
      <button
        key={o.id}
        type="button"
        aria-pressed={value === o.id}
        onClick={() => onChange(o.id)}
        className={`min-h-[2.5rem] flex-shrink-0 whitespace-nowrap rounded-full px-4 text-sm font-medium ${
          value === o.id
            ? 'bg-pokemon-blue text-white'
            : 'bg-white text-gray-700 active:bg-gray-200 dark:bg-gray-800 dark:text-gray-200 dark:active:bg-gray-700'
        }`}
      >
        {o.label}
        {o.count !== undefined && <span className="ml-1.5 tabular-nums opacity-70">{o.count}</span>}
      </button>
    ))}
  </div>
  );
};

/** Eintrag der Sammlung in einer Zeile: Bild, Name, Set, Wert. */
export const ItemRow: React.FC<{ row: CollectionRow; rank?: number; onOpen: (row: CollectionRow) => void }> = ({ row, rank, onOpen }) => {
  const placeholder = <PhotoIcon className="h-5 w-5 text-gray-400 dark:text-gray-600" aria-hidden="true" />;
  return (
    <li className="[contain-intrinsic-size:auto_72px] [content-visibility:auto]">
      <button
        type="button"
        onClick={() => onOpen(row)}
        className="flex min-h-[4.5rem] w-full items-center gap-3 px-3 py-2 text-left active:bg-gray-100 dark:active:bg-gray-700"
      >
        {rank !== undefined && (
          <span className="w-5 flex-shrink-0 text-center text-sm font-semibold tabular-nums text-gray-500 dark:text-gray-400">{rank}</span>
        )}
        <span className="relative flex h-14 w-10 flex-shrink-0 items-center justify-center overflow-hidden rounded bg-gray-100 dark:bg-gray-900">
          {row.image ? (
            <Thumbnail image={row.image} alt="" className="absolute inset-0 h-full w-full object-contain" fallback={placeholder} />
          ) : (
            placeholder
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium text-gray-900 dark:text-gray-100">{row.name}</span>
          <span className="block truncate text-sm text-gray-500 dark:text-gray-400">
            {row.quantity > 1 && `${row.quantity}× · `}
            {row.group}
          </span>
        </span>
        <span className="flex-shrink-0 text-right tabular-nums">
          <span className="block font-semibold text-gray-900 dark:text-gray-100">{formatEur(row.value)}</span>
          <span className={`block text-xs ${profitClass(row.profit)}`}>{formatSignedEur(row.profit)}</span>
        </span>
      </button>
    </li>
  );
};

export const rowListClass = `${panelClass} divide-y divide-gray-100 overflow-hidden dark:divide-gray-700`;
