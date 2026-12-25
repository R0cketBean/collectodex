import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useFolderSync } from '../../hooks/useFolderSync';
import { isMobileApp } from '../../utils/platform';

/** Bleibt stehen, solange der Abgleich auf eine Bestätigung wartet; vorher kommt nichts von anderen Geräten an. */
const FolderSyncNotice: React.FC = () => {
  const { outcome, settings } = useFolderSync();
  const { pathname } = useLocation();
  const target = isMobileApp() ? '/abgleich' : '/settings';
  if (!outcome?.ask || settings.paused || pathname === target) return null;
  return (
    <div
      role="status"
      className="mx-2 mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-lg bg-blue-50 px-4 py-3 text-sm text-gray-800 dark:bg-gray-700 dark:text-gray-100"
    >
      <span>Der Abgleich wartet auf deine Bestätigung.</span>
      <Link to={target} className="font-medium underline">
        Ansehen
      </Link>
    </div>
  );
};

export default FolderSyncNotice;
