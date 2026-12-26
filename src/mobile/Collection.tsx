import React, { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { HeartIcon, MagnifyingGlassIcon, PlusIcon } from '@heroicons/react/24/outline';
import { useCategoriesData } from '../context/CollectionContext';
import { useWishlist } from '../hooks/useWishlist';
import { formatEur, formatInteger } from '../utils/format';
import { inputClass, secondaryButtonClass } from '../utils/formStyles';
import {
  COLLECTION_SORTS,
  duplicateRows,
  groupRows,
  isCollectionSort,
  rowsOfView,
  searchRows,
  sortRows,
  VIEW_ALL,
  VIEW_DUPLICATES,
} from './collectionRows';
import PageHeader, { headerButtonClass } from './PageHeader';
import ScrollTools from './ScrollTools';
import { Chips, ItemRow, panelClass, Profit, rowListClass } from './ui';
import { useCollectionRows } from './useCollectionRows';
import { useItemEditor } from './useItemEditor';

// Sammlung am iPhone: alle Kategorien in einer Liste. Ansicht und Sortierung
// stehen in der Adresse, damit „Zurück“ und Verweise von der Startseite passen.

const Collection: React.FC = () => {
  const rows = useCollectionRows();
  const categories = useCategoriesData();
  const wishes = useWishlist();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState('');
  const search = useDeferredValue(query);
  const { editor, edit, create } = useItemEditor();

  const visible = useMemo(
    () => categories.filter((c) => !c.hidden && c.attributes?.length > 0).sort((a, b) => a.order - b.order),
    [categories]
  );
  const wanted = params.get('ansicht') ?? VIEW_ALL;
  const view = wanted === VIEW_DUPLICATES || visible.some((c) => c.id === wanted) ? wanted : VIEW_ALL;
  const sortParam = params.get('sort');
  const sort = isCollectionSort(sortParam) ? sortParam : 'wert';
  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    next.set(key, value);
    setParams(next, { replace: true });
  };

  // ?eintrag=<id>: Sprung aus Suche oder Katalog. Danach aus der Adresse nehmen,
  // sonst öffnet „Zurück“ den Eintrag noch einmal.
  const entryId = params.get('eintrag');
  const entry = entryId ? rows.find((r) => r.item.id === entryId) : undefined;
  useEffect(() => {
    if (!entry) return;
    edit(entry.category, entry.item);
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('eintrag');
        return next;
      },
      { replace: true }
    );
  }, [entry, edit, setParams]);

  const views = useMemo(
    () => [
      { id: VIEW_ALL, label: 'Alle', count: rows.length },
      ...visible.map((c) => ({ id: c.id, label: c.name, count: rows.filter((r) => r.category.id === c.id).length })),
      { id: VIEW_DUPLICATES, label: 'Doppelte', count: duplicateRows(rows).length },
    ],
    [rows, visible]
  );
  const shown = useMemo(() => sortRows(searchRows(rowsOfView(rows, view), search), sort), [rows, view, search, sort]);
  const value = shown.reduce((n, r) => n + r.value, 0);
  const cost = shown.reduce((n, r) => n + r.value - r.profit, 0);
  const category = visible.find((c) => c.id === view);

  // Auch beim Scrollen über den Filterknopf erreichbar.
  const filters = (
    <>
      <div>
        <Chips label="Ansicht" value={view} options={views} onChange={(id) => set('ansicht', id)} />
      </div>

      <div className="relative mt-2">
        <MagnifyingGlassIcon className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-gray-400" aria-hidden="true" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Name, Set, Sprache …"
          aria-label="Sammlung durchsuchen"
          className={`${inputClass} h-11 pl-10`}
        />
      </div>

      <div className="mt-2 flex items-center gap-1" role="group" aria-label="Sortieren nach">
        {COLLECTION_SORTS.map((s) => (
          <button
            key={s.id}
            type="button"
            aria-pressed={sort === s.id}
            onClick={() => set('sort', s.id)}
            className={`min-h-[2.5rem] flex-1 rounded-lg text-sm font-medium ${
              sort === s.id ? 'bg-white text-gray-900 shadow-sm dark:bg-gray-700 dark:text-gray-100' : 'text-gray-500 dark:text-gray-400'
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>
    </>
  );

  return (
    <div className="px-2">
      <PageHeader
        title="Sammlung"
        actions={
          <>
          <Link
            to="/wunschliste"
            aria-label={`Wunschliste, ${wishes.length} Karten`}
            className={`${headerButtonClass} px-3`}
          >
            <HeartIcon className="h-5 w-5" aria-hidden="true" />
            {wishes.length}
          </Link>
          {category ? (
            <button
              type="button"
              aria-label={`Eintrag in „${category.name}“ anlegen`}
              onClick={() => create(category)}
              className={headerButtonClass}
            >
              <PlusIcon className="h-6 w-6" aria-hidden="true" />
            </button>
          ) : (
            // Ohne gewählte Kategorie fragt das iPhone mit seiner eigenen Auswahl nach.
            <span className={headerButtonClass}>
              <PlusIcon className="h-6 w-6" aria-hidden="true" />
              <select
                aria-label="Eintrag anlegen in Kategorie"
                value=""
                onChange={(e) => {
                  const chosen = visible.find((c) => c.id === e.target.value);
                  if (chosen) create(chosen);
                }}
                className="absolute inset-0 h-full w-full opacity-0"
              >
                <option value="" disabled>
                  Kategorie wählen
                </option>
                {visible.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </span>
          )}
          </>
        }
      />

      {filters}
      <ScrollTools
        filters={filters}
        filtered={query !== '' || view !== VIEW_ALL}
        filterKey={`${search}|${view}|${sort}`}
        result={`${formatInteger(shown.length)} ${shown.length === 1 ? 'Eintrag' : 'Einträge'}`}
      />

      {shown.length > 0 && (
        <p className="mb-2 mt-2 flex flex-wrap justify-between gap-x-3 px-1 text-sm tabular-nums text-gray-600 dark:text-gray-300">
          <span>
            {formatInteger(shown.length)} {shown.length === 1 ? 'Eintrag' : 'Einträge'} · {formatEur(value)}
          </span>
          <Profit value={value} cost={cost} />
        </p>
      )}

      {shown.length === 0 ? (
        <div className={`${panelClass} mt-4 p-5 text-center text-sm text-gray-500 dark:text-gray-400`}>
          {query ? (
            <>
              <p>Kein Eintrag passt zu „{query}“.</p>
              <button type="button" onClick={() => setQuery('')} className={`${secondaryButtonClass} mt-3`}>
                Suche löschen
              </button>
            </>
          ) : view === VIEW_DUPLICATES ? (
            'Du hast keine Karte doppelt.'
          ) : (
            'Hier ist noch nichts. Lege mit dem Plus einen Eintrag an oder scanne eine Karte.'
          )}
        </div>
      ) : sort === 'set' ? (
        groupRows(shown).map((g) => (
          <section key={g.group} className="mt-4 first:mt-0">
            <h2 className="mb-1.5 flex justify-between gap-3 px-1 text-sm font-semibold text-gray-700 dark:text-gray-200">
              <span className="truncate">{g.group}</span>
              <span className="flex-shrink-0 font-normal tabular-nums text-gray-500 dark:text-gray-400">
                {g.rows.length} · {formatEur(g.value)}
              </span>
            </h2>
            <ul className={rowListClass}>
              {g.rows.map((row) => (
                <ItemRow key={row.item.id} row={row} onOpen={(r) => edit(r.category, r.item)} />
              ))}
            </ul>
          </section>
        ))
      ) : (
        <ul className={rowListClass}>
          {shown.map((row) => (
            <ItemRow key={row.item.id} row={row} onOpen={(r) => edit(r.category, r.item)} />
          ))}
        </ul>
      )}
      {editor}
    </div>
  );
};

export default Collection;
