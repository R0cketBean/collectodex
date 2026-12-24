// Nach dem Cardmarket-Import: bietet den Sprung zu neu angelegten Einträgen an,
// damit man deren Werte (z. B. den aktuellen Wert) gleich prüfen kann.

import React from 'react';
import type { Category, CollectionItem } from '../../types/models';
import { primaryButtonClass, secondaryButtonClass } from '../../utils/formStyles';
import Overlay from '../common/Overlay';

interface Props {
  items: CollectionItem[];
  categories: Array<Pick<Category, 'id' | 'name'>>;
  /** `edit`: gleich das Bearbeiten-Fenster öffnen, sonst nur hinspringen. */
  onOpen: (item: CollectionItem, edit: boolean) => void;
  onClose: () => void;
}

const itemName = (item: CollectionItem) => String(item.values?.name || 'Ohne Namen');

const CreatedItemsDialog: React.FC<Props> = ({ items, categories, onOpen, onClose }) => {
  const single = items.length === 1 ? items[0] : null;
  const categoryName = (item: CollectionItem) => categories.find((c) => c.id === item.categoryId)?.name ?? '';
  return (
    <Overlay>
    <div
      className="fixed z-20 inset-0 bg-black/40 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cm-created-title"
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
    >
      <div className="bg-white dark:bg-gray-800 rounded-lg shadow-xl w-full max-w-md max-h-[90vh] flex flex-col">
        <div className="p-4 border-b border-gray-200 dark:border-gray-700">
          <h2 id="cm-created-title" className="text-lg font-medium text-gray-900 dark:text-gray-100">
            {single ? `„${itemName(single)}“ neu angelegt` : `${items.length} Artikel neu angelegt`}
          </h2>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
            Als aktueller Wert steht vorerst der Kaufpreis.{' '}
            {single ? 'Möchtest du zum neuen Artikel wechseln oder ihn bearbeiten?' : 'Möchtest du einen der neuen Artikel bearbeiten?'}
          </p>
        </div>
        {!single && (
          <ul className="overflow-y-auto p-4 space-y-2">
            {items.map((item) => (
              <li key={item.id} className="flex items-center justify-between gap-3 text-sm">
                <span className="min-w-0">
                  <span className="block truncate text-gray-900 dark:text-gray-100">{itemName(item)}</span>
                  <span className="block truncate text-xs text-gray-500 dark:text-gray-400">{categoryName(item)}</span>
                </span>
                <button
                  onClick={() => onOpen(item, true)}
                  className={secondaryButtonClass}
                  aria-label={`${itemName(item)} bearbeiten`}
                >
                  Bearbeiten
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap justify-end gap-2 p-4 border-t border-gray-200 dark:border-gray-700">
          <button onClick={onClose} className={secondaryButtonClass} autoFocus={!single}>
            Hier bleiben
          </button>
          {single && (
            <>
              <button onClick={() => onOpen(single, false)} className={secondaryButtonClass}>
                Zum Artikel
              </button>
              <button onClick={() => onOpen(single, true)} className={primaryButtonClass} autoFocus>
                Bearbeiten
              </button>
            </>
          )}
        </div>
      </div>
    </div>
    </Overlay>
  );
};

export default CreatedItemsDialog;
