import React from 'react';
import { Link } from 'react-router-dom';
import { ChevronRightIcon, Cog6ToothIcon } from '@heroicons/react/24/outline';

/** Fünfter Punkt der unteren Leiste. Der Abgleich mit dem Mac/PC kommt hier dazu. */
const More: React.FC = () => (
  <div className="px-2 py-6">
    <h1 className="text-2xl font-semibold text-gray-900 dark:text-gray-100">Mehr</h1>
    <Link
      to="/settings"
      className="mt-6 flex items-center gap-3 rounded-lg bg-white p-4 text-gray-900 shadow active:bg-gray-100 dark:bg-gray-800 dark:text-gray-100 dark:active:bg-gray-700"
    >
      <Cog6ToothIcon className="h-6 w-6 text-gray-500 dark:text-gray-400" aria-hidden="true" />
      <span className="flex-1">Einstellungen</span>
      <ChevronRightIcon className="h-5 w-5 text-gray-400" aria-hidden="true" />
    </Link>
    <p className="mt-6 text-sm text-gray-500 dark:text-gray-400">
      Vorabversion {__APP_VERSION__}. Der Abgleich mit Mac und PC fehlt hier noch.
    </p>
  </div>
);

export default More;
