import React, { useCallback, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { RectangleStackIcon, TrashIcon } from '@heroicons/react/24/outline';
import ItemModal from '../components/items/ItemModal';
import { useCollectionActions, useItemsData } from '../context/CollectionContext';
import { useFeedback } from '../context/FeedbackContext';
import type { Category, CollectionItem } from '../types/models';
import { catalogCardHref } from '../utils/catalogItem';
import { captureRemoved, restoreRemoved } from '../utils/undo';

/** Eintrag an Ort und Stelle ansehen, ändern, löschen oder neu anlegen (iPhone, Kartenscanner). */
export const useItemEditor = () => {
  const items = useItemsData();
  const { addItem, updateItem, deleteItem, setItems } = useCollectionActions();
  const { notify } = useFeedback();
  const [target, setTarget] = useState<{ category: Category; item: CollectionItem | null } | null>(null);
  const close = () => setTarget(null);
  const itemsRef = useRef(items);
  itemsRef.current = items;

  const remove = (item: CollectionItem) => {
    const removed = captureRemoved(items, [item.id]);
    deleteItem(item.id);
    close();
    notify(`„${String(item.values?.name || 'Eintrag')}“ gelöscht`, { undo: () => setItems((prev) => restoreRemoved(prev, removed)) });
  };

  const item = target?.item ?? null;
  const editor = target && (
    <ItemModal
      category={target.category}
      item={item}
      onSave={(values, options) => {
        close();
        if (!item) return addItem(target.category.id, values, options);
        updateItem(item.id, values);
        notify('Eintrag gespeichert');
        return item.id;
      }}
      onCancel={close}
      footer={
        item && (
          <div className="mt-3 flex gap-3">
            {item.catalog && (
              <Link
                to={catalogCardHref(item.catalog)}
                className="flex min-h-[2.75rem] flex-1 items-center justify-center gap-2 text-sm font-medium text-pokemon-blue dark:text-blue-300"
              >
                <RectangleStackIcon className="h-5 w-5" aria-hidden="true" /> Im Katalog
              </Link>
            )}
            <button
              type="button"
              onClick={() => remove(item)}
              className="flex min-h-[2.75rem] flex-1 items-center justify-center gap-2 text-sm font-medium text-red-600 dark:text-red-400"
            >
              <TrashIcon className="h-5 w-5" aria-hidden="true" /> Löschen
            </button>
          </div>
        )
      }
    />
  );
  const edit = useCallback((category: Category, entry: CollectionItem) => setTarget({ category, item: entry }), []);
  // Für gerade angelegte Einträge: erst beim Aufruf nachsehen, dann stehen sie in der Sammlung.
  const editById = useCallback((category: Category, id: string) => {
    const entry = itemsRef.current.find((i) => i.id === id);
    if (entry) setTarget({ category, item: entry });
  }, []);
  const create = useCallback((category: Category) => setTarget({ category, item: null }), []);
  return { editor, edit, editById, create };
};
