import React, { useState, Suspense, lazy } from 'react';
import { Link } from 'react-router-dom';
import {
  ChartBarIcon,
  CurrencyEuroIcon,
  ArchiveBoxIcon
} from '@heroicons/react/24/solid';
import {
  useCategoriesData,
  useItemsData,
  useDerived,
  useCollectionActions,
} from '../context/CollectionContext';
import { colorClassForCategory } from '../utils/categoryVisuals';
import GettingStarted from '../components/dashboard/GettingStarted';
import EmptyState from '../components/common/EmptyState';
import Thumbnail from '../components/common/Thumbnail';
import { primaryButtonClass } from '../utils/formStyles';
import { firstEntryHref } from '../utils/onboarding';
import { getPrimaryImage } from '../utils/itemImages';
import { historyPoints, historySince } from '../utils/valueHistory';

// recharts (~1 MB) wird verzögert geladen, damit es nicht im Start-Bundle
// liegt (#19). Bis die Charts geladen sind, zeigt Suspense einen Platzhalter.
const ValueDistributionChart = lazy(() =>
  import('../components/dashboard/DashboardCharts').then((m) => ({
    default: m.ValueDistributionChart,
  }))
);
const ValueHistoryChart = lazy(() =>
  import('../components/dashboard/DashboardCharts').then((m) => ({
    default: m.ValueHistoryChart,
  }))
);

const ChartFallback: React.FC = () => (
  <div className="flex items-center justify-center h-full text-gray-400 dark:text-gray-500 text-sm">
    Diagramm wird geladen…
  </div>
);
import { SquaresPlusIcon, ArchiveBoxIcon as ArchiveBoxOutlineIcon, StarIcon, CubeIcon, DocumentIcon, PhotoIcon } from '@heroicons/react/24/outline';
import { formatEur, formatSignedEur } from '../utils/format';

// Map von Icon-Namen zu Icon-Komponenten
const iconMap: Record<string, React.ElementType> = {
  collection: SquaresPlusIcon,
  archive: ArchiveBoxOutlineIcon,
  star: StarIcon,
  cube: CubeIcon,
  photograph: PhotoIcon,
  document: DocumentIcon,
  currency: CurrencyEuroIcon,
  trending: ChartBarIcon,
  items: ArchiveBoxIcon
};

// Farben für das Tortendiagramm
const COLORS = ['#0088FE', '#00C49F', '#FFBB28', '#FF8042', '#8884D8', '#FF6E6E'];

// Dashboard-Komponente
const Dashboard: React.FC = () => {
  // Re-Render-Isolation (#18): gezielt nur die genutzten Slices abonnieren.
  const categories = useCategoriesData();
  const items = useItemsData();
  const { summary, valueHistory } = useDerived();
  const { calculateItemValue } = useCollectionActions();
  const [timeRange, setTimeRange] = useState<'day' | 'week' | 'month' | 'quarter' | 'halfyear' | 'year' | 'all'>('all');
  
  // Sortiere Kategorien nach Reihenfolge
  const sortedCategories = [...categories].sort((a, b) => a.order - b.order);
  
  // Daten für das Tortendiagramm aus den Kategorien erstellen
  // Nur Kategorien mit Wert > 0 einbeziehen
  const pieData = Object.entries(summary.categorySummaries)
    .filter(([_, data]) => data.value > 0)
    .map(([_categoryId, data]) => ({
      name: data.name,
      value: data.value
    }));
  
  // Hilfsfunktion, um das richtige Icon zu rendern
  const renderIcon = (iconName?: string) => {
    const IconComponent = iconName && iconMap[iconName] ? iconMap[iconName] : SquaresPlusIcon;
    return <IconComponent className="h-6 w-6 text-white" aria-hidden="true" />;
  };

  // Echte Wertentwicklung (#26): direkt aus den gespeicherten Tages-Snapshots,
  // gefiltert nach dem gewählten Zeitraum. Keine Interpolation/Fabrikation mehr.
  const RANGE_DAYS: Record<string, number> = {
    month: 30,
    quarter: 90,
    halfyear: 180,
    year: 365,
  };
  const valueData = historyPoints(historySince(valueHistory, RANGE_DAYS[timeRange]));

  // Solange erst <2 Tages-Snapshots existieren, lässt sich noch keine Kurve
  // zeichnen — wir zeigen dann einen Aufbau-Hinweis.
  const historyTooSparse = valueData.length < 2;

  return (
    <div>
      <h1 className="text-2xl font-semibold text-gray-900 dark:text-gray-100">Dashboard</h1>

      {/* Einstieg für neue Nutzer; verschwindet, sobald alles eingerichtet ist. */}
      <GettingStarted />
      
      {/* Kennzahlen-Karten */}
      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {/* Gesamtwert */}
        <div className="bg-white dark:bg-gray-800 rounded-lg shadow overflow-hidden">
          <div className="px-4 py-5 sm:p-6">
            <div className="flex items-center">
              <div className="flex-shrink-0 bg-green-500 rounded-md p-3">
                {renderIcon('currency')}
              </div>
              <div className="ml-4 min-w-0 flex-1">
                <h3 className="text-base font-medium text-gray-900 dark:text-gray-100 truncate">Gesamtwert</h3>
                <p className="mt-1 text-lg sm:text-xl font-semibold text-gray-900 dark:text-gray-100">
                  <span className="whitespace-nowrap">{formatEur(summary.totalValue)}</span>
                </p>
              </div>
            </div>
          </div>
        </div>
        
        {/* Gewinn/Verlust */}
        <div className="bg-white dark:bg-gray-800 rounded-lg shadow overflow-hidden">
          <div className="px-4 py-5 sm:p-6">
            <div className="flex items-center">
              <div className="flex-shrink-0 bg-blue-500 rounded-md p-3">
                {renderIcon('trending')}
              </div>
              <div className="ml-4 min-w-0 flex-1">
                <h3 className="text-base font-medium text-gray-900 dark:text-gray-100 truncate">Gewinn/Verlust</h3>
                <p className={`mt-1 text-lg sm:text-xl font-semibold ${summary.profitLoss >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                  {formatSignedEur(summary.profitLoss)}
                  {summary.totalCost > 0 && (
                    <span className="block text-xs sm:text-sm font-normal text-gray-500 dark:text-gray-400">
                      ({Math.round((summary.profitLoss / summary.totalCost) * 100)}%)
                    </span>
                  )}
                </p>
              </div>
            </div>
          </div>
        </div>
        
        {/* Anzahl Items */}
        <div className="bg-white dark:bg-gray-800 rounded-lg shadow overflow-hidden">
          <div className="px-4 py-5 sm:p-6">
            <div className="flex items-center">
              <div className="flex-shrink-0 bg-yellow-500 rounded-md p-3">
                {renderIcon('items')}
              </div>
              <div className="ml-4 min-w-0 flex-1">
                <h3 className="text-base font-medium text-gray-900 dark:text-gray-100 truncate">Anzahl Items</h3>
                <p className="mt-1 text-lg sm:text-xl font-semibold text-gray-900 dark:text-gray-100">
                  {summary.totalItems}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
      
      {/* Diagramme */}
      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Verteilung des Werts */}
        <div className="bg-white dark:bg-gray-800 rounded-lg shadow p-4 sm:p-6">
          <h2 className="text-base sm:text-lg font-medium text-gray-900 dark:text-gray-100 mb-3 sm:mb-4 text-center sm:text-left">Verteilung des Sammlungswerts</h2>
          <div className="h-56 sm:h-64 px-0 sm:px-4">
            <Suspense fallback={<ChartFallback />}>
              <ValueDistributionChart pieData={pieData} colors={COLORS} />
            </Suspense>
          </div>
          {pieData.length === 0 && (
            <div className="text-center mt-4 text-sm text-gray-500 dark:text-gray-400">
              Hier siehst du, wie sich der Wert auf deine Kategorien verteilt, sobald Einträge einen Wert haben.
            </div>
          )}
        </div>
        
        {/* Wertentwicklung */}
        <div className="bg-white dark:bg-gray-800 rounded-lg shadow p-4 sm:p-6">
          <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center mb-3 sm:mb-4">
            <h2 className="text-base sm:text-lg font-medium text-gray-900 dark:text-gray-100 mb-2 sm:mb-0 text-center sm:text-left">Wertentwicklung</h2>
            <div className="flex justify-center sm:justify-end flex-wrap gap-1 sm:gap-2">
              <button
                onClick={() => setTimeRange('month')}
                className={`px-2 py-1 text-xs sm:text-sm rounded-md ${timeRange === 'month' ? 'bg-pokemon-blue text-white' : 'bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-200'}`}
              >
                1M
              </button>
              <button
                onClick={() => setTimeRange('quarter')}
                className={`px-2 py-1 text-xs sm:text-sm rounded-md ${timeRange === 'quarter' ? 'bg-pokemon-blue text-white' : 'bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-200'}`}
              >
                3M
              </button>
              <button
                onClick={() => setTimeRange('halfyear')}
                className={`px-2 py-1 text-xs sm:text-sm rounded-md ${timeRange === 'halfyear' ? 'bg-pokemon-blue text-white' : 'bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-200'}`}
              >
                6M
              </button>
              <button
                onClick={() => setTimeRange('year')}
                className={`px-2 py-1 text-xs sm:text-sm rounded-md ${timeRange === 'year' ? 'bg-pokemon-blue text-white' : 'bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-200'}`}
              >
                1J
              </button>
              <button
                onClick={() => setTimeRange('all')}
                className={`px-2 py-1 text-xs sm:text-sm rounded-md ${timeRange === 'all' ? 'bg-pokemon-blue text-white' : 'bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-200'}`}
              >
                Alle
              </button>
            </div>
          </div>
          <div className="h-56 sm:h-64">
            <Suspense fallback={<ChartFallback />}>
              <ValueHistoryChart valueData={valueData} />
            </Suspense>
          </div>
          {historyTooSparse && (
            <div className="text-center mt-4 text-sm text-gray-500 dark:text-gray-400">
              Die Wert-Historie wird ab jetzt täglich aufgebaut – die Kurve
              füllt sich mit der Zeit.
            </div>
          )}
        </div>
      </div>
      
      {/* Top-Performer */}
      <div className="mt-8">
        <h2 className="text-base sm:text-lg font-medium text-gray-900 dark:text-gray-100 mb-3 sm:mb-4 text-center sm:text-left">Top-Performer</h2>
        <div className="bg-white dark:bg-gray-800 shadow overflow-hidden rounded-lg">
          {items.length === 0 ? (
            <EmptyState
              plain
              icon={ChartBarIcon}
              title="Noch keine Einträge"
              actions={
                <Link to={firstEntryHref(categories)} className={primaryButtonClass}>
                  Ersten Eintrag anlegen
                </Link>
              }
            >
              Hier stehen die Einträge mit dem größten Gewinn, sobald du Kaufpreis und aktuellen Wert gepflegt hast.
            </EmptyState>
          ) : (
            <ul className="divide-y divide-gray-200 dark:divide-gray-700">
              {items
                .filter(item => {
                  // Berechne den profitLoss-Wert für das Item
                  const calculatedValues = calculateItemValue(item);
                  const profitLoss = calculatedValues.profitLoss;
                  // Filtere nur Items mit positivem Gewinn
                  return typeof profitLoss === 'number' && profitLoss > 0;
                })
                .sort((a, b) => {
                  // Sortiere nach profitLoss absteigend
                  const profitLossA = calculateItemValue(a).profitLoss || 0;
                  const profitLossB = calculateItemValue(b).profitLoss || 0;
                  return profitLossB - profitLossA;
                })
                .slice(0, 5) // Nur die Top 5 anzeigen
                .map(item => {
                  const calculatedValues = calculateItemValue(item);
                  const profitLoss = calculatedValues.profitLoss || 0;
                  const category = categories.find(c => c.id === item.categoryId);
                  const nameAttribute = category?.attributes.find(attr => attr.id === 'name');
                  const itemName = nameAttribute ? String(item.values[nameAttribute.id] || 'Unbenannt') : 'Unbenannt';
                  
                  // Farbe für die Kategorie ermitteln (gewählte Farbe oder
                  // order-basierter Fallback, #63)
                  const colorClass = category
                    ? colorClassForCategory(category)
                    : 'bg-gray-500';
                  
                  // Bild des Eintrags; ohne Bild steht hier das Zeichen der Kategorie.
                  const image = getPrimaryImage(item.images);
                  const categoryBadge = (
                    <div className={`flex h-10 w-10 items-center justify-center rounded-full ${colorClass}`}>
                      {renderIcon(category?.icon)}
                    </div>
                  );

                  return (
                    <li key={item.id}>
                      <Link 
                        to={`/category/${item.categoryId}?highlight=${item.id}`} 
                        className="block hover:bg-gray-50 dark:hover:bg-gray-700"
                      >
                        <div className="px-4 py-3 sm:px-6 flex items-center">
                          <div className="flex h-14 w-14 flex-shrink-0 items-center justify-center">
                            {image ? (
                              <Thumbnail image={image} alt="" className="h-full w-full rounded object-contain" fallback={categoryBadge} />
                            ) : (
                              categoryBadge
                            )}
                          </div>
                          <div className="ml-4 flex-1 min-w-0">
                            <div className="flex items-center justify-between">
                              <p className="text-sm font-medium text-gray-900 dark:text-gray-100 truncate">
                                {itemName}
                              </p>
                              <p className="ml-2 text-sm font-medium text-green-600 whitespace-nowrap">
                                {formatSignedEur(profitLoss)}
                              </p>
                            </div>
                            <p className="text-sm text-gray-500 dark:text-gray-400 truncate">
                              {category?.name || 'Unbekannte Kategorie'}
                            </p>
                          </div>
                        </div>
                      </Link>
                    </li>
                  );
                })}
            </ul>
          )}
        </div>
      </div>
      
      {/* Kategorien-Schnellzugriff */}
      <div className="mt-8">
        <h2 className="text-base sm:text-lg font-medium text-gray-900 dark:text-gray-100 mb-3 sm:mb-4 text-center sm:text-left">Kategorien</h2>
        <div className="grid grid-cols-1 gap-3 sm:gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {sortedCategories.map((category) => {
            const categorySummary = summary.categorySummaries[category.id] || {
              name: category.name,
              count: 0,
              value: 0,
              cost: 0,
              profitLoss: 0
            };
            
            // Gewählte Kategorie-Farbe oder order-basierter Fallback (#63)
            const colorClass = colorClassForCategory(category);
            
            return (
              <Link 
                key={category.id}
                to={`/category/${category.id}`} 
                className="bg-white dark:bg-gray-800 overflow-hidden shadow rounded-lg hover:shadow-lg transition-shadow duration-300"
              >
                <div className="px-4 py-4 sm:p-6">
                  <div className="flex items-center">
                    <div className={`flex-shrink-0 ${colorClass} rounded-md p-2 sm:p-3`}>
                      {renderIcon(category.icon)}
                    </div>
                    <div className="ml-3 sm:ml-5 w-0 flex-1">
                      <h3 className="text-sm sm:text-base font-medium text-gray-900 dark:text-gray-100 truncate">{category.name}</h3>
                      <p className="mt-1 text-xs sm:text-sm text-gray-500 dark:text-gray-400 truncate">
                        {formatEur(categorySummary.value)} ({categorySummary.count} Einträge)
                      </p>
                    </div>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      </div>
      
      {/* Hinweis, wenn keine Kategorien vorhanden sind */}
      {categories.length === 0 && (
        <EmptyState
          className="mt-8"
          icon={ArchiveBoxOutlineIcon}
          title="Keine Kategorien vorhanden"
          actions={
            <Link to="/category-management" className={primaryButtonClass}>
              Kategorie anlegen
            </Link>
          }
        >
          Kategorien ordnen deine Sammlung, zum Beispiel Sealed-Produkte, gegradete Karten und Einzelkarten. Lege die
          erste an, danach kannst du Einträge erfassen.
        </EmptyState>
      )}
    </div>
  );
};

export default Dashboard;