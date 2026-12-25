import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ChartBarIcon, ChevronRightIcon, HeartIcon, ScaleIcon, Square2StackIcon } from '@heroicons/react/24/outline';
import { useDerived } from '../context/CollectionContext';
import { useWishlist } from '../hooks/useWishlist';
import { PURPOSE_KEY } from '../utils/scanPurpose';
import { formatEur, formatInteger } from '../utils/format';
import { primaryButtonClass, secondaryButtonClass } from '../utils/formStyles';
import { duplicateRows, sortRows, VIEW_DUPLICATES } from './collectionRows';
import FirstSteps from './FirstSteps';
import PageHeader, { CardMark, headerColor, headerMarkClass } from './PageHeader';
import { ItemRow, panelClass, Profit, rowListClass, SectionTitle } from './ui';
import { useCollectionRows } from './useCollectionRows';
import { useItemEditor } from './useItemEditor';

// Startseite am iPhone: Wert auf einen Blick, die häufigsten Wege und die
// wertvollsten Einträge. Am Mac/PC gibt es dafür das Dashboard.

const TOP = 5;

const startSorting = () => {
  try {
    localStorage.setItem(PURPOSE_KEY, 'sort');
  } catch {
    // Dann öffnet sich der Scanner im zuletzt gewählten Modus.
  }
};

const Home: React.FC = () => {
  const { summary } = useDerived();
  const rows = useCollectionRows();
  const wishes = useWishlist();
  const { editor, edit } = useItemEditor();
  const top = useMemo(() => sortRows(rows.filter((r) => r.value > 0), 'wert').slice(0, TOP), [rows]);
  const duplicates = useMemo(() => duplicateRows(rows).length, [rows]);
  const pieces = rows.reduce((n, r) => n + r.quantity, 0);

  const shortcuts = [
    { label: 'Sichten', hint: 'Lohnt sich?', href: '/scanner', icon: ScaleIcon, onClick: startSorting },
    { label: 'Doppelte', hint: formatInteger(duplicates), href: `/sammlung?ansicht=${VIEW_DUPLICATES}`, icon: Square2StackIcon },
    { label: 'Wünsche', hint: formatInteger(wishes.length), href: '/wunschliste', icon: HeartIcon },
    { label: 'Statistik', hint: 'Verlauf', href: '/statistik', icon: ChartBarIcon },
  ];

  return (
    <div className="px-2">
      <PageHeader
        title={
          <span className="flex items-center gap-2.5">
            <CardMark className="h-7 flex-shrink-0 text-pokemon-yellow" />
            CollectODex
          </span>
        }
      />
      {/* Setzt das Band des Kopfes fort; der Streifen darüber füllt die Lücke beim Zurückfedern. */}
      <Link
        to="/statistik"
        className={`relative -mx-4 -mt-3 block rounded-b-3xl px-5 pb-5 pt-1 text-white before:absolute before:inset-x-0 before:bottom-full before:h-screen before:bg-inherit active:text-blue-100 ${headerColor}`}
      >
        <span className="absolute inset-0 overflow-hidden rounded-b-3xl" aria-hidden="true">
          <CardMark className={`${headerMarkClass} -top-24`} />
        </span>
        <span className="relative flex items-center justify-between text-sm font-medium text-blue-100">
          Gesamtwert
          <ChevronRightIcon className="h-5 w-5" aria-hidden="true" />
        </span>
        <span className="relative mt-1 block text-4xl font-bold tabular-nums">{formatEur(summary.totalValue)}</span>
        <span className="relative mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="rounded-full bg-white px-3 py-1 font-semibold dark:bg-gray-900">
            <Profit value={summary.totalValue} cost={summary.totalCost} />
          </span>
          <span className="tabular-nums text-blue-100">
            {formatInteger(rows.length)} {rows.length === 1 ? 'Eintrag' : 'Einträge'} · {formatInteger(pieces)} Stück
          </span>
        </span>
      </Link>

      <div className="mt-3 grid grid-cols-4 gap-2">
        {shortcuts.map((s) => (
          <Link
            key={s.label}
            to={s.href}
            onClick={s.onClick}
            className={`${panelClass} flex flex-col items-center px-1 py-3 text-center active:bg-gray-100 dark:active:bg-gray-700`}
          >
            <s.icon className="h-6 w-6 text-pokemon-blue dark:text-pokemon-yellow" aria-hidden="true" />
            <span className="mt-1 text-sm font-medium text-gray-900 dark:text-gray-100">{s.label}</span>
            <span className="text-xs tabular-nums text-gray-500 dark:text-gray-400">{s.hint}</span>
          </Link>
        ))}
      </div>

      <FirstSteps
        fallback={
          rows.length === 0 && (
            <div className={`${panelClass} mt-6 p-5 text-center`}>
              <h2 className="font-semibold text-gray-900 dark:text-gray-100">Noch ist hier nichts</h2>
              <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                Scanne deine erste Karte oder suche sie im Katalog. Danach siehst du hier Wert und wertvollste Karten.
              </p>
              <div className="mt-4 flex gap-3">
                <Link to="/scanner" className={`${primaryButtonClass} flex-1`}>
                  Scannen
                </Link>
                <Link to="/katalog" className={`${secondaryButtonClass} flex-1`}>
                  Zum Katalog
                </Link>
              </div>
            </div>
          )
        }
      />
      {top.length > 0 && (
        <section>
          <SectionTitle
            action={
              <Link to="/sammlung?sort=wert" className="px-2 py-2 text-sm font-medium text-pokemon-blue dark:text-blue-300">
                Alle ansehen
              </Link>
            }
          >
            Am wertvollsten
          </SectionTitle>
          <ul className={rowListClass}>
            {top.map((row) => (
              <ItemRow key={row.item.id} row={row} onOpen={(r) => edit(r.category, r.item)} />
            ))}
          </ul>
        </section>
      )}
      {editor}
    </div>
  );
};

export default Home;
