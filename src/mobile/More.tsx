import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowsRightLeftIcon, ChartBarIcon, ChevronRightIcon, Cog6ToothIcon, HeartIcon } from '@heroicons/react/24/outline';
import PageHeader from './PageHeader';
import { rowListClass } from './ui';

const LINKS = [
  { name: 'Abgleich mit Mac und PC', href: '/abgleich', icon: ArrowsRightLeftIcon },
  { name: 'Wunschliste', href: '/wunschliste', icon: HeartIcon },
  { name: 'Statistik', href: '/statistik', icon: ChartBarIcon },
  { name: 'Einstellungen', href: '/settings', icon: Cog6ToothIcon },
];

/** Fünfter Punkt der unteren Leiste. */
const More: React.FC = () => (
  <div className="px-2">
    <PageHeader title="Mehr" />
    <ul className={rowListClass}>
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
      Vorabversion {__APP_VERSION__}, Stand {new Date(__BUILD_TIME__).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}
    </p>
  </div>
);

export default More;
