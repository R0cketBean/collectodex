import { useMemo } from 'react';
import { useCategoriesData, useCollectionActions, useItemsData } from '../context/CollectionContext';
import { buildRows } from './collectionRows';

export const useCollectionRows = () => {
  const items = useItemsData();
  const categories = useCategoriesData();
  const { calculateItemValue } = useCollectionActions();
  return useMemo(() => buildRows(items, categories, calculateItemValue), [items, categories, calculateItemValue]);
};
