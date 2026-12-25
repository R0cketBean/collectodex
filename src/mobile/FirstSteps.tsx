import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CheckCircleIcon, ChevronRightIcon } from '@heroicons/react/24/solid';
import { useDerived, useItemsData } from '../context/CollectionContext';
import { loadFolderSync, useFolderSyncSettings } from '../hooks/folderSyncStore';
import { loadCatalogOwned, useCatalogOwned } from '../hooks/useCatalogOwned';
import { COLLECT_STACK_KEY, loadStack, SORT_STACK_KEY } from '../hooks/useScanStack';
import { primaryButtonClass, secondaryButtonClass } from '../utils/formStyles';
import { PURPOSE_KEY } from '../utils/scanPurpose';
import { asksForStart, firstSteps, readFirstSteps, showsFirstSteps, updateFirstSteps, type FirstStepsState } from './startGuide';
import { panelClass } from './ui';

const startCollecting = () => {
  try {
    localStorage.setItem(PURPOSE_KEY, 'collect');
  } catch {
    // Dann öffnet sich der Scanner im zuletzt gewählten Modus.
  }
};

/**
 * Einstieg auf der Startseite: erst die Frage nach einer vorhandenen
 * Sammlung, danach „Erste Schritte“. `fallback` steht da, wenn beides nicht
 * (mehr) nötig ist.
 */
const FirstSteps: React.FC<{ fallback: React.ReactNode }> = ({ fallback }) => {
  const navigate = useNavigate();
  const { isInitialized } = useDerived();
  const items = useItemsData();
  const owned = useCatalogOwned();
  const { connected } = useFolderSyncSettings();
  const [scannedCount] = useState(() => loadStack(COLLECT_STACK_KEY).length + loadStack(SORT_STACK_KEY).length);
  const [state, setState] = useState(readFirstSteps);
  // Bis alles geladen ist, bleibt der Platz leer; sonst blitzt der Einstieg bei jedem Start kurz auf.
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let alive = true;
    const done = () => alive && setLoaded(true);
    void Promise.all([loadFolderSync(), loadCatalogOwned()]).then(done, done);
    return () => {
      alive = false;
    };
  }, []);
  if (!loaded || !isInitialized) return null;

  const update = (change: Partial<FirstStepsState>) => setState(updateFirstSteps(change));
  const facts = { itemCount: items.length, scannedCount, ownedCount: Object.keys(owned).length, connected };

  if (asksForStart(facts, state)) {
    return (
      <section aria-labelledby="einstieg" className={`${panelClass} mt-6 p-5`}>
        <p className="text-sm font-medium text-pokemon-blue dark:text-pokemon-yellow">Willkommen bei CollectODex</p>
        <h2 id="einstieg" className="mt-1 text-lg font-semibold text-gray-900 dark:text-gray-100">
          Hast du schon eine Sammlung am Mac oder PC?
        </h2>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          Dann holst du sie über einen gemeinsamen Ordner hierher, z. B. in iCloud Drive.
        </p>
        <div className="mt-4 space-y-3">
          <button
            type="button"
            className={`${primaryButtonClass} w-full`}
            onClick={() => {
              update({ start: 'elsewhere' });
              navigate('/abgleich');
            }}
          >
            Ja, hierher holen
          </button>
          <button type="button" className={`${secondaryButtonClass} w-full`} onClick={() => update({ start: 'new' })}>
            Nein, neu anfangen
          </button>
        </div>
      </section>
    );
  }

  const steps = firstSteps(facts, state);
  if (!showsFirstSteps(steps, state)) return <>{fallback}</>;
  return (
    <section aria-labelledby="erste-schritte" className={`${panelClass} mt-6 overflow-hidden`}>
      <div className="flex items-center justify-between pl-4 pr-2 pt-2">
        <h2 id="erste-schritte" className="text-lg font-semibold text-gray-900 dark:text-gray-100">
          Erste Schritte
          <span className="ml-2 text-sm font-normal tabular-nums text-gray-500 dark:text-gray-400">
            {steps.filter((s) => s.done).length} von {steps.length}
          </span>
        </h2>
        <button
          type="button"
          onClick={() => update({ dismissed: true })}
          className="min-h-[2.75rem] px-2 text-sm text-gray-500 active:text-gray-900 dark:text-gray-400 dark:active:text-gray-100"
        >
          Ausblenden
        </button>
      </div>
      <ol className="divide-y divide-gray-100 dark:divide-gray-700">
        {steps.map((step, index) => (
          <li key={step.id}>
            <Link
              to={step.href}
              onClick={step.id === 'scan' ? startCollecting : undefined}
              className="flex min-h-[4rem] items-center gap-3 px-4 py-3 active:bg-gray-100 dark:active:bg-gray-700"
            >
              {step.done ? (
                <CheckCircleIcon className="h-7 w-7 flex-shrink-0 text-green-500" aria-hidden="true" />
              ) : (
                <span
                  aria-hidden="true"
                  className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full border border-gray-300 text-sm font-semibold tabular-nums text-gray-600 dark:border-gray-600 dark:text-gray-300"
                >
                  {index + 1}
                </span>
              )}
              <span className="min-w-0 flex-1">
                <span className="block font-medium text-gray-900 dark:text-gray-100">
                  {step.title}
                  {step.done && <span className="sr-only"> (erledigt)</span>}
                </span>
                {!step.done && <span className="block text-sm text-gray-500 dark:text-gray-400">{step.text}</span>}
              </span>
              <ChevronRightIcon className="h-5 w-5 flex-shrink-0 text-gray-400" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
};

export default FirstSteps;
