import React from 'react';
import { PencilSquareIcon } from '@heroicons/react/24/outline';
import { useCategoriesData, useItemsData } from '../../context/CollectionContext';
import type { Category, CollectionItem } from '../../types/models';
import { secondaryButtonSmallClass } from '../../utils/formStyles';

// Kartenscanner: Der zuletzt übernommene Eintrag bleibt erreichbar, um z. B.
// Kaufpreis oder Zustand gleich zu ergänzen, ohne den Scanner zu verlassen.

interface LastAddedProps {
  itemId: string | null;
  onEdit: (category: Category, item: CollectionItem) => void;
}

const LastAdded: React.FC<LastAddedProps> = ({ itemId, onEdit }) => {
  const items = useItemsData();
  const categories = useCategoriesData();
  // Aus der Sammlung gelesen: gelöschte Einträge verschwinden, Änderungen zeigen sich sofort.
  const item = itemId ? items.find((i) => i.id === itemId) : undefined;
  const category = item && categories.find((c) => c.id === item.categoryId);
  if (!item || !category) return null;
  const name = String(item.values?.name || 'Eintrag');

  return (
    <section
      aria-label="Zuletzt übernommen"
      className="mt-2 flex items-center gap-3 rounded-lg border border-gray-200 px-3 py-2 dark:border-gray-700"
    >
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs text-gray-500 dark:text-gray-400">Zuletzt übernommen in „{category.name}“</p>
        <p className="truncate text-sm font-medium text-gray-900 dark:text-gray-100">{name}</p>
      </div>
      <button
        type="button"
        onClick={() => onEdit(category, item)}
        aria-label={`${name} bearbeiten`}
        className={`min-h-[2.75rem] flex-shrink-0 ${secondaryButtonSmallClass}`}
      >
        <PencilSquareIcon className="h-4 w-4" aria-hidden="true" /> Bearbeiten
      </button>
    </section>
  );
};

export default LastAdded;
