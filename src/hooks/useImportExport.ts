// Import/Export- und Reset-Orchestrierung, herausgelöst aus dem
// CollectionContext (#14). Die reinen Bau-/Parse-Helfer leben bereits in
// services/excelExport.ts; hier liegt nur die Orchestrierung, die State und
// Storage zusammenbringt. Der Hook bekommt die benötigten State-Teile und
// Setter als Abhängigkeiten übergeben, damit der Context schlanker wird und
// Daten-State sauber von I/O getrennt ist.

import React from 'react';
import {
  Category,
  CollectionItem,
  CollectionSummary,
  DEFAULT_CATEGORIES,
} from '../types/models';
import {
  buildCategoryExcel,
  buildCategoryExcelTemplate,
  buildCollectionExcel,
} from '../services/excelExport';
import * as StorageService from '../services/StorageService';

interface UseImportExportDeps {
  categories: Category[];
  items: CollectionItem[];
  summary: CollectionSummary;
  setCategories: React.Dispatch<React.SetStateAction<Category[]>>;
  setItems: React.Dispatch<React.SetStateAction<CollectionItem[]>>;
  getCategoryById: (id: string) => Category | undefined;
  getItemsByCategoryId: (categoryId: string) => CollectionItem[];
  calculateItemValue: (item: CollectionItem) => { [key: string]: any };
}

export interface ImportExportApi {
  exportData: () => { categories: Category[]; items: CollectionItem[] };
  importData: (data: { categories: Category[]; items: CollectionItem[] }) => Promise<void>;
  resetToDefaults: () => void;
  exportCategoryAsExcel: (categoryId: string) => Promise<Blob | null>;
  createExcelTemplate: (categoryId: string) => Promise<Blob | null>;
  exportCollectionAsExcel: () => Promise<Blob | null>;
}

/**
 * Standardkategorien im Auslieferungszustand. Sie gelten als nie geändert:
 * Beim Abgleich mit einem frisch eingerichteten Gerät sollen sie keine
 * angepassten Kategorien überschreiben (#172).
 */
export const freshDefaultCategories = (): Category[] =>
  DEFAULT_CATEGORIES.map((cat) => ({ ...cat, createdAt: new Date(), updatedAt: new Date(0) }));

export function useImportExport(deps: UseImportExportDeps): ImportExportApi {
  const {
    categories,
    items,
    summary,
    setCategories,
    setItems,
    getCategoryById,
    getItemsByCategoryId,
    calculateItemValue,
  } = deps;

  const exportData = () => {
    // Optimiere den Export, indem wir die Daten in Batches verarbeiten
    // und unnötige temporäre Kopien vermeiden

    // Original categories ohne Änderungen zurückgeben
    // weil beim Import sowieso normalisiert wird
    return {
      categories,
      items,
    };
  };

  /**
   * Übernimmt einen vollständigen Stand – in einem Schritt, damit nie jemand
   * eine halb gefüllte Liste sieht und weiterverarbeitet (Abgleich).
   */
  const importData = async (data: { categories: Category[]; items: CollectionItem[] }): Promise<void> => {
    const asDate = (value: unknown): Date => {
      const date = value instanceof Date ? value : new Date(typeof value === 'string' ? value : NaN);
      return Number.isNaN(date.getTime()) ? new Date() : date;
    };
    const withDates = <T extends { createdAt: Date; updatedAt: Date }>(entry: T): T => ({
      ...entry,
      createdAt: asDate(entry.createdAt),
      updatedAt: asDate(entry.updatedAt),
    });
    // Auch Datumswerte innerhalb der Felder kommen aus der Datei als Text.
    const dateValues = (values: CollectionItem['values']): CollectionItem['values'] =>
      Object.fromEntries(
        Object.entries(values ?? {}).map(([key, value]) => {
          const isDate = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(value);
          const date = isDate ? new Date(value) : null;
          return [key, date && !Number.isNaN(date.getTime()) ? date : value];
        })
      );

    const items = (data.items ?? []).map((item) => ({ ...withDates(item), values: dateValues(item.values) }));
    if (data.categories) setCategories(data.categories.map(withDates));
    setItems(items);
    // Sofort sichern; auch eine leere Sammlung, die der entprellte Speicherweg
    // aus Vorsicht nicht schreibt (#30).
    await StorageService.setData(StorageService.STORAGE_KEYS.ITEMS, items);
  };

  const resetToDefaults = () => {
    // Standardkategorien mit Datum-Objekten
    const defaultCategoriesWithDates = freshDefaultCategories();

    setCategories(defaultCategoriesWithDates);
    setItems([]);

    // Speichere die Standardwerte im Speicher
    StorageService.setData(StorageService.STORAGE_KEYS.CATEGORIES, defaultCategoriesWithDates);
    StorageService.setData(StorageService.STORAGE_KEYS.ITEMS, []);
  };

  // Excel-Funktionen
  const exportCategoryAsExcel = async (categoryId: string): Promise<Blob | null> => {
    const category = getCategoryById(categoryId);
    if (!category) return null;
    return buildCategoryExcel(
      category,
      getItemsByCategoryId(categoryId),
      calculateItemValue,
    );
  };

  const createExcelTemplate = async (categoryId: string): Promise<Blob | null> => {
    const category = getCategoryById(categoryId);
    if (!category) return null;
    return buildCategoryExcelTemplate(category);
  };

  const exportCollectionAsExcel = async (): Promise<Blob | null> => {
    return buildCollectionExcel(categories, items, summary, calculateItemValue);
  };

  return {
    exportData,
    importData,
    resetToDefaults,
    exportCategoryAsExcel,
    createExcelTemplate,
    exportCollectionAsExcel,
  };
}
