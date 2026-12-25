import React from 'react';
import { Link } from 'react-router-dom';
import { ChartBarIcon, ChevronRightIcon, Cog6ToothIcon, HeartIcon } from '@heroicons/react/24/outline';
import { rowListClass } from './ui';

const LINKS = [
  { name: 'Wunschliste', href: '/wunschliste', icon: HeartIcon },
  { name: 'Statistik', href: '/statistik', icon: ChartBarIcon },
  { name: 'Einstellungen', href: '/settings', icon: Cog6ToothIcon },
];

/** Fünfter Punkt der unteren Leiste. Der Abgleich mit dem Mac/PC kommt hier dazu. */
const More: React.FC = () => (
  <div className="px-2">
    <h1 className="px-1 text-2xl font-semibold text-gray-900 dark:text-gray-100">Mehr</h1>
    <ul className={`${rowListClass} mt-3`}>
      {LINKS.map((l) => (
        <li key={l.href}>
          <Link to={l.href} className="flex min-h-[3.5rem] items-center gap-3 px-4 text-gray-900 active:bg-gray-100 dark:text-gray-100 dark:active:bg-gray-700">
            <l.icon className="h-6 w-6 text-gray-500 dark:text-gray-400" aria-hidden="true" />
            <span className="flex-1">{l.name}</span>
            <ChevronRightIcon className="h-5 w-5 text-gray-400" aria-hidden="true" />
          </Link>
        </li>
      ))}
    </ul>
    <p className="mt-4 px-1 text-sm text-gray-500 dark:text-gray-400">
      Vorabversion {__APP_VERSION__}, Stand {new Date(__BUILD_TIME__).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}. Der Abgleich mit Mac und PC
      fehlt hier noch.
    </p>
  </div>
);

export default More;
