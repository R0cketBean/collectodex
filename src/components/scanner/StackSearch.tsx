import React from 'react';
import { MagnifyingGlassIcon, XMarkIcon } from '@heroicons/react/24/outline';
import { inputClass } from '../../utils/formStyles';
import type { StackEntry } from '../../utils/scanStack';

// Suchfeld über der Stapelliste; die Summen darüber gelten weiter für den ganzen Stapel.

const StackSearch: React.FC<{
  query: string;
  onQuery: (query: string) => void;
  /** Gefundene Einträge. */
  hits: StackEntry[];
}> = ({ query, onQuery, hits }) => {
  const active = query.trim() !== '';
  const cards = hits.reduce((n, e) => n + e.quantity, 0);
  return (
    <div className="flex flex-wrap items-center gap-3 border-b border-gray-200 px-4 py-2 dark:border-gray-700">
      <div className="relative min-w-0 flex-1 basis-56">
        <MagnifyingGlassIcon className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" aria-hidden="true" />
        <input
          type="text"
          value={query}
          aria-label="Im Stapel suchen"
          placeholder="Im Stapel suchen: Name, Set oder Nummer"
          onChange={(e) => onQuery(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && onQuery('')}
          className={`${inputClass} py-1.5 pl-8 pr-8`}
        />
        {active && (
          <button
            type="button"
            onClick={() => onQuery('')}
            aria-label="Suche leeren"
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
          >
            <XMarkIcon className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>
      <span role="status" className="text-xs tabular-nums text-gray-500 dark:text-gray-400">
        {active &&
          (hits.length === 0
            ? 'Nichts gefunden'
            : `${hits.length} Treffer · ${cards} ${cards === 1 ? 'Karte' : 'Karten'}`)}
      </span>
    </div>
  );
};

export default StackSearch;
