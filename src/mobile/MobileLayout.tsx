import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ArchiveBoxIcon,
  CameraIcon,
  EllipsisHorizontalCircleIcon,
  HomeIcon,
  MagnifyingGlassIcon,
  RectangleStackIcon,
} from '@heroicons/react/24/outline';
import GlobalSearch from '../components/common/GlobalSearch';
import FolderSyncNotice from '../components/sync/FolderSyncNotice';
import { CardMark, headerButtonClass, headerColor, headerMarkClass, HeaderSlot } from './PageHeader';

// Rahmen der iPhone-App: Kopf (Inhalt kommt von der Seite, siehe PageHeader), Inhalt, darunter eine feste Leiste mit fünf Punkten.
// Die Seiten selbst sind dieselben wie in der Desktop-App.

const TABS = [
  { name: 'Start', href: '/', icon: HomeIcon, also: ['/statistik'] },
  { name: 'Sammlung', href: '/sammlung', icon: ArchiveBoxIcon, also: ['/category', '/wunschliste'] },
  { name: 'Scanner', href: '/scanner', icon: CameraIcon, also: [] },
  { name: 'Katalog', href: '/katalog', icon: RectangleStackIcon, also: [] },
  { name: 'Mehr', href: '/mehr', icon: EllipsisHorizontalCircleIcon, also: ['/settings', '/abgleich'] },
];

const isActive = (path: string, tab: (typeof TABS)[number]) =>
  (tab.href === '/' ? path === '/' : path.startsWith(tab.href)) || tab.also.some((prefix) => path.startsWith(prefix));

const MobileLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { pathname } = useLocation();
  const [searchOpen, setSearchOpen] = useState(false);
  const [slot, setSlot] = useState<HTMLDivElement | null>(null);
  const mainRef = useRef<HTMLElement>(null);
  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
  }, [pathname]);

  return (
    <div className="flex h-[100dvh] flex-col overflow-hidden bg-gray-100 dark:bg-gray-900">
      <header className={`relative z-10 overflow-hidden pt-[env(safe-area-inset-top)] text-white ${headerColor}`}>
        <CardMark className={`${headerMarkClass} -bottom-24`} />
        <div className="relative flex min-h-[3.5rem] items-center gap-2 px-4 pb-2 pt-1">
          <div ref={setSlot} className="flex min-w-0 flex-1 items-center gap-2" />
          <button type="button" aria-label="Sammlung durchsuchen" onClick={() => setSearchOpen(true)} className={headerButtonClass}>
            <MagnifyingGlassIcon className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Den Seitenabstand bringen die meisten Seiten selbst mit. */}
      <main ref={mainRef} className="relative z-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-2 pb-6 pt-3">
        <FolderSyncNotice />
        <HeaderSlot.Provider value={slot}>{children}</HeaderSlot.Provider>
      </main>

      <nav
        aria-label="Hauptnavigation"
        className="flex border-t border-gray-200 bg-white pb-[env(safe-area-inset-bottom)] dark:border-gray-800 dark:bg-gray-950"
      >
        {TABS.map((tab) => {
          const active = isActive(pathname, tab);
          return (
            <Link
              key={tab.href}
              to={tab.href}
              aria-current={active ? 'page' : undefined}
              className={`flex min-h-[50px] flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium active:opacity-60 ${
                active ? 'text-pokemon-blue dark:text-pokemon-yellow' : 'text-gray-500 dark:text-gray-400'
              }`}
            >
              <tab.icon className="h-6 w-6" aria-hidden="true" />
              {tab.name}
            </Link>
          );
        })}
      </nav>

      {searchOpen && <GlobalSearch onClose={() => setSearchOpen(false)} />}
    </div>
  );
};

export default MobileLayout;
