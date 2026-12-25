import React, { lazy, Suspense, useMemo, useState } from 'react';
import { useCategoriesData, useDerived } from '../context/CollectionContext';
import { colorClassForCategory } from '../utils/categoryVisuals';
import { formatEur, formatInteger } from '../utils/format';
import { historyPoints, historySince } from '../utils/valueHistory';
import { sortRows } from './collectionRows';
import { Chips, ItemRow, panelClass, Profit, rowListClass, SectionTitle } from './ui';
import { useCollectionRows } from './useCollectionRows';
import { useItemEditor } from './useItemEditor';

// Kleine Statistik fürs iPhone: Wertverlauf, Verteilung, Top 10. Rendite,
// Haltedauer und Verlauf je Kategorie bleiben am Mac/PC.

const ValueHistoryChart = lazy(() =>
  import('../components/dashboard/DashboardCharts').then((m) => ({ default: m.ValueHistoryChart }))
);

const RANGES = [
  { id: '30', label: '1 Monat' },
  { id: '90', label: '3 Monate' },
  { id: '365', label: '1 Jahr' },
  { id: '0', label: 'Alles' },
];

const Stats: React.FC = () => {
  const { summary, valueHistory } = useDerived();
  const categories = useCategoriesData();
  const rows = useCollectionRows();
  const { editor, edit } = useItemEditor();
  const [range, setRange] = useState('0');
  const points = useMemo(() => historyPoints(historySince(valueHistory, Number(range) || undefined)), [valueHistory, range]);
  const top = useMemo(() => sortRows(rows.filter((r) => r.value > 0), 'wert').slice(0, 10), [rows]);
  const shares = categories
    .map((c) => ({ category: c, value: summary.categorySummaries[c.id]?.value ?? 0 }))
    .filter((s) => s.value > 0)
    .sort((a, b) => b.value - a.value);

  return (
    <div className="px-2">
      <h1 className="px-1 text-2xl font-semibold text-gray-900 dark:text-gray-100">Statistik</h1>
      <dl className={`${panelClass} mt-3 grid grid-cols-2 gap-x-4 gap-y-3 p-4`}>
        <div>
          <dt className="text-sm text-gray-500 dark:text-gray-400">Aktueller Wert</dt>
          <dd className="text-xl font-semibold tabular-nums text-gray-900 dark:text-gray-100">{formatEur(summary.totalValue)}</dd>
        </div>
        <div>
          <dt className="text-sm text-gray-500 dark:text-gray-400">Investiert</dt>
          <dd className="text-xl font-semibold tabular-nums text-gray-900 dark:text-gray-100">{formatEur(summary.totalCost)}</dd>
        </div>
        <div className="col-span-2 border-t border-gray-100 pt-3 dark:border-gray-700">
          <dt className="text-sm text-gray-500 dark:text-gray-400">Gewinn/Verlust</dt>
          <dd className="text-xl font-semibold">
            <Profit value={summary.totalValue} cost={summary.totalCost} />
          </dd>
        </div>
      </dl>

      <SectionTitle>Wertverlauf</SectionTitle>
      <Chips label="Zeitraum" value={range} options={RANGES} onChange={setRange} />
      <div className={`${panelClass} mt-2 p-3`}>
        {points.length < 2 ? (
          <p className="py-8 text-center text-sm text-gray-500 dark:text-gray-400">
            Die App merkt sich den Wert einmal am Tag. Ab dem zweiten Tag in diesem Zeitraum entsteht hier eine Kurve.
          </p>
        ) : (
          <div className="h-56">
            <Suspense fallback={null}>
              <ValueHistoryChart valueData={points} />
            </Suspense>
          </div>
        )}
      </div>

      {shares.length > 0 && (
        <>
          <SectionTitle>Verteilung</SectionTitle>
          <ul className={`${panelClass} space-y-3 p-4`}>
            {shares.map(({ category, value }) => {
              const percent = (value / summary.totalValue) * 100;
              return (
                <li key={category.id}>
                  <div className="flex justify-between gap-3 text-sm">
                    <span className="truncate text-gray-900 dark:text-gray-100">{category.name}</span>
                    <span className="flex-shrink-0 tabular-nums text-gray-600 dark:text-gray-300">
                      {formatEur(value)} · {formatInteger(percent)} %
                    </span>
                  </div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-700" aria-hidden="true">
                    <div className={`h-full rounded-full ${colorClassForCategory(category)}`} style={{ width: `${percent}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {top.length > 0 && (
        <>
          <SectionTitle>Top 10</SectionTitle>
          <ul className={rowListClass}>
            {top.map((row, i) => (
              <ItemRow key={row.item.id} row={row} rank={i + 1} onOpen={(r) => edit(r.category, r.item)} />
            ))}
          </ul>
        </>
      )}
      <p className="mt-4 px-1 text-xs text-gray-500 dark:text-gray-400">
        Rendite, Haltedauer und den Verlauf je Kategorie findest du in der App am Mac oder PC.
      </p>
      {editor}
    </div>
  );
};

export default Stats;
