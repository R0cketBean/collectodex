import React, { useState } from 'react';
import { ArchiveBoxIcon, ScaleIcon, ViewfinderCircleIcon } from '@heroicons/react/24/outline';
import Scanner from '../pages/Scanner';
import { primaryButtonClass } from '../utils/formStyles';
import { readFirstSteps, updateFirstSteps } from './startGuide';
import PageHeader from './PageHeader';
import { panelClass } from './ui';

const POINTS = [
  { icon: ViewfinderCircleIcon, title: 'Karte in den Rahmen halten', text: 'Kurz ruhig halten, dann löst die App selbst aus.' },
  { icon: ArchiveBoxIcon, title: 'Sammeln', text: 'Erfasst Karten für deine Sammlung.' },
  { icon: ScaleIcon, title: 'Sichten', text: 'Zeigt bei Doppelten, was sich zu verkaufen lohnt. Deine Sammlung bleibt dabei, wie sie ist.' },
];

/** Vor dem allerersten Scan ein kurzer Hinweis; erst danach fragt iOS nach der Kamera. */
const ScannerStart: React.FC = () => {
  const [seen, setSeen] = useState(() => readFirstSteps().scannerSeen);
  if (seen) return <Scanner />;
  return (
    <div className="px-2">
      <PageHeader title="Scanner" />
      <section aria-labelledby="scanner-hinweis" className={`${panelClass} p-5`}>
        <h2 id="scanner-hinweis" className="text-lg font-semibold text-gray-900 dark:text-gray-100">
          So scannst du
        </h2>
        <ul className="mt-4 space-y-4">
          {POINTS.map((p) => (
            <li key={p.title} className="flex gap-3">
              <p.icon className="h-7 w-7 flex-shrink-0 text-pokemon-blue dark:text-pokemon-yellow" aria-hidden="true" />
              <div>
                <h3 className="font-medium text-gray-900 dark:text-gray-100">{p.title}</h3>
                <p className="text-sm text-gray-500 dark:text-gray-400">{p.text}</p>
              </div>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-sm text-gray-500 dark:text-gray-400">
          Beim ersten Mal fragt das iPhone, ob CollectODex die Kamera benutzen darf. Die Bilder werden nur auf dem iPhone gelesen.
        </p>
        <button
          type="button"
          className={`${primaryButtonClass} mt-5 w-full`}
          onClick={() => {
            updateFirstSteps({ scannerSeen: true });
            setSeen(true);
          }}
        >
          Los geht’s
        </button>
      </section>
    </div>
  );
};

export default ScannerStart;
