import React from 'react';
import { ArrowTopRightOnSquareIcon, ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import { useCatalogSettings } from '../../hooks/useCatalogSettings';
import { cardmarketProductUrl } from '../../services/tcgdex';
import { buildCardmarketFilter } from '../../utils/catalogSettings';
import { openExternal } from '../../utils/openExternal';
import type { StackEntry } from '../../utils/scanStack';

// Direkter Weg aus einer Stapelzeile zur Cardmarket-Seite der Karte: mit
// Verkäuferland und Mindestzustand aus den Einstellungen (oder dem gewählten
// Zustand der Karte), Sprache immer die der gescannten Karte, bei „RH“ nur Reverse Holo. Auf schmalen Fenstern bleibt nur das Symbol.

interface StackCardmarketLinkProps {
  entry: Pick<StackEntry, 'name' | 'lang' | 'variant' | 'condition' | 'price'>;
  /** Preis unklar oder „ab“ und Schnitt weit auseinander: auffällig als Hinweis zeigen. */
  unsure?: boolean;
}

const StackCardmarketLink: React.FC<StackCardmarketLinkProps> = ({ entry, unsure = false }) => {
  const settings = useCatalogSettings();
  const Icon = unsure ? ExclamationTriangleIcon : ArrowTopRightOnSquareIcon;
  return (
    <button
      type="button"
      onClick={() =>
        openExternal(
          cardmarketProductUrl(entry.price?.idProduct, entry.name, buildCardmarketFilter(settings, entry.lang, true, entry.variant, entry.condition))
        )
      }
      aria-label={unsure ? `${entry.name}: Preis auf Cardmarket nachsehen` : `${entry.name} auf Cardmarket öffnen`}
      title={
        !unsure
          ? 'Auf Cardmarket öffnen'
          : entry.price?.unclear
            ? 'Die Preisquelle verwechselt diese Karte – auf Cardmarket nachsehen'
            : '„ab“ und Schnitt liegen weit auseinander – auf Cardmarket nachsehen'
      }
      className={`inline-flex flex-shrink-0 items-center gap-1 rounded px-1.5 py-1 text-xs font-medium ${
        unsure
          ? 'text-amber-600 hover:bg-amber-100 dark:text-amber-400 dark:hover:bg-amber-900/40'
          : 'text-pokemon-blue hover:bg-gray-100 dark:text-blue-300 dark:hover:bg-gray-700'
      }`}
    >
      <span className="hidden lg:inline">Cardmarket</span>
      <Icon className="h-4 w-4" aria-hidden="true" />
    </button>
  );
};

export default StackCardmarketLink;
