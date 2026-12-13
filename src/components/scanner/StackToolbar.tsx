import React from 'react';
import { ArrowDownIcon, ArrowUpIcon, MagnifyingGlassIcon, XMarkIcon } from '@heroicons/react/24/outline';
import { formatEur } from '../../services/tcgdex';
import { inputClass, selectClass } from '../../utils/formStyles';
import type { StackEntry } from '../../utils/scanStack';
import {
  DEFAULT_DIRECTION,
  NO_FILTER,
  stackOptions,
  type StackFilter,
  type StackSort,
  type StackSortKey,
} from '../../utils/stackView';

// Suche, Filter und Sortierung über der Stapelliste. Die Summen darüber und
// der Export gelten weiter für den ganzen Stapel.

const LANG_LABEL = { de: 'Deutsch', en: 'Englisch', ja: 'Japanisch' } as const;
const LANG_SHORT = { de: 'DE', en: 'EN', ja: 'JP' } as const;
const SORT_LABEL: Record<StackSortKey, string> = {
  price: 'Preis',
  set: 'Set',
  name: 'Name',
  language: 'Sprache',
  quantity: 'Anzahl',
  scanned: 'Zuletzt gescannt',
  meta: 'Meta',
};
const DIRECTION_LABEL: Record<StackSortKey, { asc: string; desc: string }> = {
  price: { asc: 'günstigste zuerst', desc: 'teuerste zuerst' },
  set: { asc: 'A bis Z', desc: 'Z bis A' },
  name: { asc: 'A bis Z', desc: 'Z bis A' },
  language: { asc: 'DE, EN, JP', desc: 'JP, EN, DE' },
  quantity: { asc: 'wenigste zuerst', desc: 'meiste zuerst' },
  scanned: { asc: 'älteste zuerst', desc: 'neueste zuerst' },
  meta: { asc: 'wenig gespielte zuerst', desc: 'meistgespielte zuerst' },
};
const BASE_SORT_KEYS = (Object.keys(SORT_LABEL) as StackSortKey[]).filter((key) => key !== 'meta');
const smallSelect = `${selectClass} w-auto max-w-[14rem] py-1 text-sm`;

const StackToolbar: React.FC<{
  stack: StackEntry[];
  shown: StackEntry[];
  filter: StackFilter;
  onFilter: (filter: StackFilter) => void;
  sort: StackSort;
  onSort: (sort: StackSort) => void;
  priceOf: (e: StackEntry) => number | null;
  /** Abweichende Texte und Sortierungen, z. B. für die Wunschliste. */
  searchLabel?: string;
  sortKeys?: StackSortKey[];
  scannedLabel?: string;
  /** Anzahl Zeilen mit Meta-Hinweis; erst damit gibt es Filter und Sortierung danach. */
  metaCount?: number;
}> = ({
  stack,
  shown,
  filter,
  onFilter,
  sort,
  onSort,
  priceOf,
  searchLabel = 'Im Stapel suchen',
  sortKeys = BASE_SORT_KEYS,
  scannedLabel = SORT_LABEL.scanned,
  metaCount = 0,
}) => {
  // Eine gespeicherte Meta-Sortierung bleibt wählbar, auch solange die Daten laden.
  const keys: StackSortKey[] = metaCount > 0 || sort.key === 'meta' ? [...sortKeys, 'meta'] : sortKeys;
  const options = stackOptions(stack, filter.lang);
  const set = (patch: Partial<StackFilter>) => onFilter({ ...filter, ...patch });
  const active = filter.query.trim() !== '' || filter.lang !== 'all' || filter.variant !== 'all' || filter.set !== 'all' || filter.meta;
  const cards = shown.reduce((n, e) => n + e.quantity, 0);
  const value = shown.reduce((n, e) => n + (priceOf(e) ?? 0) * e.quantity, 0);
  const direction = DIRECTION_LABEL[sort.key][sort.direction];
  return (
    <div className="space-y-2 border-b border-gray-200 px-4 py-2 dark:border-gray-700">
      <div className="relative">
        <MagnifyingGlassIcon className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" aria-hidden="true" />
        <input
          type="text"
          value={filter.query}
          aria-label={searchLabel}
          placeholder={`${searchLabel}: Name, Set oder Nummer`}
          onChange={(e) => set({ query: e.target.value })}
          onKeyDown={(e) => e.key === 'Escape' && set({ query: '' })}
          className={`${inputClass} py-1.5 pl-8 pr-8`}
        />
        {filter.query !== '' && (
          <button
            type="button"
            onClick={() => set({ query: '' })}
            aria-label="Suche leeren"
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
          >
            <XMarkIcon className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {options.langs.length > 1 && (
          <select
            aria-label="Nach Sprache filtern"
            value={filter.lang}
            onChange={(e) => set({ lang: e.target.value as StackFilter['lang'], set: 'all' })}
            className={smallSelect}
          >
            <option value="all">Alle Sprachen</option>
            {options.langs.map((l) => (
              <option key={l} value={l}>
                {LANG_LABEL[l]}
              </option>
            ))}
          </select>
        )}
        {(options.sets.length > 1 || filter.set !== 'all') && (
          <select
            aria-label="Nach Set filtern"
            value={filter.set}
            onChange={(e) => set({ set: e.target.value })}
            className={smallSelect}
          >
            <option value="all">Alle Sets</option>
            {options.sets.map((s) => (
              <option key={s.key} value={s.key}>
                {s.name}
                {filter.lang === 'all' && options.langs.length > 1 ? ` (${LANG_SHORT[s.lang]})` : ''}
              </option>
            ))}
          </select>
        )}
        {options.variants.length > 1 || filter.variant !== 'all' ? (
          <select
            aria-label="Nach Fassung filtern"
            value={filter.variant}
            onChange={(e) => set({ variant: e.target.value as StackFilter['variant'] })}
            className={smallSelect}
          >
            <option value="all">Alle Fassungen</option>
            <option value="normal">Ohne Reverse Holo</option>
            <option value="reverse">Nur Reverse Holo</option>
          </select>
        ) : null}
        {metaCount > 0 && (
          <label className="flex items-center gap-1.5 whitespace-nowrap text-sm text-gray-700 dark:text-gray-300">
            <input type="checkbox" checked={filter.meta} onChange={(e) => set({ meta: e.target.checked })} className="rounded" />
            Nur Meta
          </label>
        )}
        <div className="ml-auto flex items-center gap-1">
          <label className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300">
            <span className="whitespace-nowrap">Sortieren</span>
            <select
              aria-label="Sortieren nach"
              value={sort.key}
              onChange={(e) => {
                const key = e.target.value as StackSortKey;
                onSort({ key, direction: DEFAULT_DIRECTION[key] });
              }}
              className={smallSelect}
            >
              {keys.map((key) => (
                <option key={key} value={key}>
                  {key === 'scanned' ? scannedLabel : SORT_LABEL[key]}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={() => onSort({ ...sort, direction: sort.direction === 'asc' ? 'desc' : 'asc' })}
            aria-label={`Reihenfolge umkehren (jetzt ${direction})`}
            title={`${direction} – klicken zum Umkehren`}
            className="rounded p-1.5 text-gray-500 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-700"
          >
            {sort.direction === 'asc' ? (
              <ArrowUpIcon className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ArrowDownIcon className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      <div role="status" className="text-xs tabular-nums text-gray-600 dark:text-gray-300">
        {active && (
          <>
            {shown.length === 0
              ? 'Keine Karte passt zur Auswahl'
              : `Auswahl: ${cards} ${cards === 1 ? 'Karte' : 'Karten'}${cards === shown.length ? '' : ` (${shown.length} verschiedene)`} · ${formatEur(value)}`}{' '}
            <button
              type="button"
              onClick={() => onFilter(NO_FILTER)}
              className="ml-1 text-pokemon-blue hover:underline dark:text-blue-300"
            >
              Alle zeigen
            </button>
          </>
        )}
      </div>
    </div>
  );
};

export default StackToolbar;
