import React, { useEffect, useState } from 'react';
import { isMobileApp } from '../../utils/platform';
import ChunkedList from '../common/ChunkedList';
import { Link } from 'react-router-dom';
import { ArrowDownTrayIcon, MinusIcon, PlusIcon, TrashIcon, XMarkIcon } from '@heroicons/react/24/outline';
import { ConditionButtons, ConditionSelect } from './ConditionPicker';
import MetaBadge from './MetaBadge';
import SortPriceField from './SortPriceField';
import SortStackImport from './SortStackImport';
import FallbackImage from '../catalog/FallbackImage';
import { useCatalogSettings } from '../../hooks/useCatalogSettings';
import StackCardmarketLink from './StackCardmarketLink';
import StackToolbar from './StackToolbar';
import { useFeedback } from '../../context/FeedbackContext';
import type { MetaUsage } from '../../hooks/useMetaUsage';
import { useStackView } from '../../hooks/useStackView';
import { catalogCardImageSources, formatEur } from '../../services/tcgdex';
import type { CatalogVariant } from '../../types/models';
import type { CardCondition } from '../../utils/cardCondition';
import type { SortPriceBasis } from '../../utils/catalogSettings';
import { formatShare, META_MIN_SHARE, type MetaUse } from '../../utils/metaUsage';
import type { StackEntry } from '../../utils/scanStack';
import {
  isPriceUnclear,
  isPriceUnsure,
  parseThreshold,
  sortPrice,
  sortStackCsv,
  sortTotals,
  sortVerdict,
  type SortVerdict,
} from '../../utils/sortStack';
import type { ImportedEntry } from '../../utils/sortStackImport';
import { inputClass, secondaryButtonSmallClass } from '../../utils/formStyles';

// Sichten-Stapel des Kartenscanners: Doppelte oder Bulk durchscannen und an
// einer Grenze in „lohnt sich“ und „Bulk“ trennen. Ändert die Sammlung nicht;
// am Ende als CSV exportieren oder leeren.

const LANG_LABEL = { de: 'DE', en: 'EN', ja: 'JP' } as const;

const VERDICT_STYLE: Record<SortVerdict, { label: string; badge: string }> = {
  valuable: { label: 'lohnt sich', badge: 'bg-green-600 text-white' },
  bulk: { label: 'Bulk', badge: 'bg-gray-200 text-gray-700 dark:bg-gray-700 dark:text-gray-200' },
  unpriced: { label: 'ohne Preis', badge: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200' },
  loading: { label: 'Preis lädt …', badge: 'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400' },
};

const verdictLabel = (e: StackEntry, verdict: SortVerdict) =>
  isPriceUnclear(e) ? 'Preis unklar' : VERDICT_STYLE[verdict].label;

const downloadText = (text: string, fileName: string) => {
  const url = window.URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', fileName);
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
};

const today = () => new Date().toISOString().slice(0, 10);

/** Große Anzeige der zuletzt gesichteten Karte – zum Sortieren auf zwei Haufen, ohne zu lesen. */
export const SortVerdictBanner: React.FC<{
  entry: StackEntry | undefined;
  threshold: number;
  basis: SortPriceBasis;
  /** Zusatz, wenn die Karte schon im Stapel lag (countNote). */
  note?: string | null;
  /** Wird die Karte gerade in Turnierdecks gespielt? */
  metaUse?: MetaUse | null;
  /** Zustand des gerade gescannten Exemplars. */
  onCondition: (key: string, condition: CardCondition | undefined) => void;
  onOwnPrice: (key: string, price: number | null) => void;
  onCheckPrice: (entry: StackEntry) => void;
}> = ({ entry, threshold, basis, note, metaUse = null, onCondition, onOwnPrice, onCheckPrice }) => {
  if (!entry) return null;
  const verdict = sortVerdict(entry, threshold, basis);
  const tone =
    verdict === 'valuable'
      ? 'border-green-500 bg-green-600 text-white'
      : verdict === 'bulk'
        ? 'border-gray-300 bg-gray-100 text-gray-700 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200'
        : 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-700 dark:bg-amber-900/30 dark:text-amber-100';
  return (
    <div role="status" aria-live="polite" className={`mt-3 rounded-xl border-2 px-4 py-3 ${tone}`}>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-2xl font-bold uppercase tracking-wide">
          {verdict === 'valuable' ? 'Lohnt sich' : verdict === 'bulk' ? 'Bulk' : verdictLabel(entry, verdict)}
        </span>
        <SortPriceField key={entry.key} entry={entry} basis={basis} size="large" onOwnPrice={onOwnPrice} />
      </div>
      <div className="mt-0.5 truncate text-sm opacity-90">
        {entry.name} · {entry.setName} · {entry.localId}
        {entry.variant === 'reverse' ? ' · Reverse Holo' : ''}
      </div>
      <MetaBadge use={metaUse} className="mt-2" />
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <ConditionButtons name={entry.name} value={entry.condition} onChange={(c) => onCondition(entry.key, c)} />
        {!isPriceUnsure(entry) && !isPriceUnclear(entry) && (
          <button type="button" onClick={() => onCheckPrice(entry)} className="text-sm font-semibold underline">
            Auf Cardmarket ansehen
          </button>
        )}
      </div>
      {isPriceUnclear(entry) && (
        <button type="button" onClick={() => onCheckPrice(entry)} className="mt-2 text-left text-sm font-semibold underline">
          Die Preisquelle verwechselt diese Karte – auf Cardmarket nachsehen und Preis eintragen
        </button>
      )}
      {isPriceUnsure(entry) && (
        <button type="button" onClick={() => onCheckPrice(entry)} className="mt-2 text-sm font-semibold underline">
          „ab“ und Schnitt liegen weit auseinander – auf Cardmarket nachsehen
        </button>
      )}
      {note && <div className="mt-2 text-sm font-semibold">{note}</div>}
    </div>
  );
};

/** Steht anstelle der großen Anzeige, solange es für die aktuelle Karte kein sicheres Ergebnis gibt. */
export const ScanNotice: React.FC<{ title: string; text: string; tone?: 'neutral' | 'warning' }> = ({
  title,
  text,
  tone = 'warning',
}) => (
  <div
    role="status"
    aria-live="polite"
    className={`mt-3 rounded-xl border-2 px-4 py-3 ${
      tone === 'warning'
        ? 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-700 dark:bg-amber-900/30 dark:text-amber-100'
        : 'border-gray-300 bg-gray-100 text-gray-700 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200'
    }`}
  >
    <div className="text-2xl font-bold">{title}</div>
    <div className="mt-0.5 text-sm opacity-90">{text}</div>
  </div>
);

interface SortStackProps {
  stack: StackEntry[];
  threshold: number;
  basis: SortPriceBasis;
  usage: MetaUsage;
  onThreshold: (value: number) => void;
  onQuantity: (key: string, quantity: number) => void;
  onVariant: (key: string, variant: CatalogVariant) => void;
  /** Zustand aller Exemplare der Zeile. */
  onCondition: (key: string, condition: CardCondition | undefined) => void;
  /** Eigenen Stückpreis setzen; `null` nimmt ihn zurück. */
  onOwnPrice: (key: string, price: number | null) => void;
  onRemove: (key: string) => void;
  onImport: (entries: ImportedEntry[], mode: 'add' | 'replace') => void;
  /** Stapel wiederherstellen („Rückgängig“ nach dem Import). */
  onRestore: (stack: StackEntry[]) => void;
  onClear: () => void;
  onOpen: (entry: StackEntry) => void;
}

const SortStack: React.FC<SortStackProps> = ({ stack, threshold, basis, usage, onThreshold, onQuantity, onVariant, onCondition, onOwnPrice, onRemove, onImport, onRestore, onClear, onOpen }) => {
  const { notify } = useFeedback();
  const settings = useCatalogSettings();
  const [confirmClear, setConfirmClear] = useState(false);
  const [thresholdText, setThresholdText] = useState(() => threshold.toFixed(2).replace('.', ','));
  useEffect(() => setThresholdText(threshold.toFixed(2).replace('.', ',')), [threshold]);
  const totals = sortTotals(stack, threshold, basis);
  const priceOf = (e: StackEntry) => sortPrice(e, basis)?.value ?? null;
  const { meta, metaOf } = usage;
  const shareOf = (e: StackEntry) => metaOf(e)?.share ?? null;
  const view = useStackView(stack, priceOf, 'collectodex_scanner_sort_stack_order', { key: 'price', direction: 'desc' }, shareOf);
  const metaCount = stack.filter((e) => shareOf(e) !== null).length;

  const commitThreshold = () => {
    const value = parseThreshold(thresholdText);
    if (value === null) setThresholdText(threshold.toFixed(2).replace('.', ','));
    else onThreshold(value);
  };

  const importCsv = (entries: ImportedEntry[], mode: 'add' | 'replace') => {
    const before = stack;
    onImport(entries, mode);
    const count = entries.reduce((n, e) => n + e.quantity, 0);
    notify(`${count} ${count === 1 ? 'Karte' : 'Karten'} importiert`, { undo: () => onRestore(before) });
  };

  const exportCsv = () => {
    downloadText(sortStackCsv(stack, threshold, basis, settings), `CollectODex-Sichten-${today()}.csv`);
    notify('Liste als CSV exportiert');
  };

  return (
    <section aria-label="Sichten-Stapel" className="rounded-lg border border-gray-200 dark:border-gray-700">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 px-4 py-3 dark:border-gray-700">
        <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
          Sichten · {totals.valuable.cards + totals.bulk.cards + totals.unpriced}{' '}
          {totals.valuable.cards + totals.bulk.cards + totals.unpriced === 1 ? 'Karte' : 'Karten'}
        </h2>
        <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
          <span className="whitespace-nowrap">Lohnt sich ab</span>
          <input
            value={thresholdText}
            inputMode="decimal"
            aria-label="Grenze in Euro"
            onChange={(e) => setThresholdText(e.target.value)}
            onFocus={(e) => e.target.select()}
            onBlur={commitThreshold}
            onKeyDown={(e) => e.key === 'Enter' && commitThreshold()}
            className={`${inputClass} w-20 py-1 text-right tabular-nums`}
          />
          <span>€</span>
        </label>
      </div>

      <div className="grid gap-2 border-b border-gray-200 px-4 py-3 sm:grid-cols-2 dark:border-gray-700">
        <div className="rounded-lg bg-green-50 px-3 py-2 dark:bg-green-900/20">
          <div className="text-xs font-medium text-green-800 dark:text-green-300">Lohnt sich · {totals.valuable.cards}</div>
          <div className="text-lg font-semibold tabular-nums text-green-900 dark:text-green-100">{formatEur(totals.valuable.value)}</div>
        </div>
        <div className="rounded-lg bg-gray-50 px-3 py-2 dark:bg-gray-800">
          <div className="text-xs font-medium text-gray-600 dark:text-gray-400">
            Bulk · {totals.bulk.cards}
            {totals.unpriced > 0 ? ` · ${totals.unpriced} ohne Preis` : ''}
          </div>
          <div className="text-lg font-semibold tabular-nums text-gray-900 dark:text-gray-100">{formatEur(totals.bulk.value)}</div>
        </div>
      </div>

      {stack.length === 0 ? (
        <p className="px-4 py-4 text-sm text-gray-500 dark:text-gray-400">
          Noch nichts gesichtet. Sichere Treffer landen automatisch hier, andere Treffer mit „Zum Stapel“.
        </p>
      ) : (
        <>
        <StackToolbar
          stack={stack}
          shown={view.shown}
          filter={view.filter}
          onFilter={view.setFilter}
          sort={view.sort}
          onSort={view.setSort}
          priceOf={priceOf}
          metaCount={metaCount}
        />
        <ChunkedList
          items={view.shown}
          rowHeight={isMobileApp() ? 150 : 64}
          className="max-h-[28rem]"
          listClassName="divide-y divide-gray-100 border-gray-100 dark:divide-gray-700 dark:border-gray-700 [&:not(:first-child)]:border-t"
          renderItem={(e) => {
            const price = priceOf(e);
            const verdict = sortVerdict(e, threshold, basis);
            const style = VERDICT_STYLE[verdict];
            return (
              // In schmalen Fenstern zweizeilig: oben die Karte, darunter Knöpfe und Preis.
              <li key={e.key} className={`flex flex-wrap items-center gap-x-3 gap-y-1 py-2 pl-1 pr-4 xl:flex-nowrap ${verdict === 'bulk' ? 'opacity-70' : ''}`}>
                {/* Streifen als eigenes Element: die Trennlinien der Liste überschreiben sonst die Rahmenfarbe. */}
                <span
                  aria-hidden="true"
                  className={`w-1 self-stretch rounded-full ${verdict === 'valuable' ? 'bg-green-500' : 'bg-transparent'}`}
                />
                <button
                  type="button"
                  onClick={() => onOpen(e)}
                  className="relative aspect-[5/7] w-10 flex-shrink-0 overflow-hidden rounded bg-gray-100 dark:bg-gray-900"
                  aria-label={`${e.name} ansehen`}
                >
                  <FallbackImage
                    sources={catalogCardImageSources(e.lang, { localId: e.localId, image: e.image }, e.setId, 'low')}
                    alt=""
                    loading="lazy"
                    showLanguageBadge={e.lang !== 'en'}
                    className="h-full w-full object-contain"
                    fallback={e.photo ? <img src={e.photo} alt="" title="Dein Scan – im Katalog liegt kein Bild vor" className="h-full w-full object-cover" /> : null}
                  />
                </button>
                <div className="min-w-0 flex-1 basis-[calc(100%-5rem)] xl:basis-0">
                  <div className="flex min-w-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onOpen(e)}
                      className="min-w-0 truncate text-left text-sm font-medium text-gray-900 hover:underline dark:text-gray-100"
                    >
                      {e.name}
                    </button>
                    <MetaBadge use={metaOf(e)} className="flex-shrink-0" />
                  </div>
                  <div className="truncate text-xs text-gray-500 dark:text-gray-400">
                    {LANG_LABEL[e.lang]} · {e.setName} · {e.localId}
                  </div>
                </div>
                <span className="ml-auto flex-shrink-0 xl:ml-0">
                  <StackCardmarketLink entry={e} unsure={isPriceUnsure(e) || isPriceUnclear(e)} />
                </span>
                {/* Feste Breite, damit die Spalten davor untereinander stehen. In schmalen Fenstern
                    reichen grüner Streifen und Abdunklung, sonst läuft die Zeile über. */}
                <span className="hidden w-24 flex-shrink-0 justify-end lg:flex">
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${style.badge}`}>
                    {verdictLabel(e, verdict)}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => onVariant(e.key, e.variant === 'reverse' ? 'normal' : 'reverse')}
                  aria-pressed={e.variant === 'reverse'}
                  aria-label={`${e.name} als Reverse Holo`}
                  title="Reverse Holo"
                  className={`flex-shrink-0 rounded-full border px-2 py-0.5 text-xs font-semibold ${
                    e.variant === 'reverse'
                      ? 'border-purple-500 bg-purple-600 text-white hover:bg-purple-700'
                      : 'border-gray-300 text-gray-500 hover:border-purple-500 hover:text-purple-600 dark:border-gray-600 dark:text-gray-400'
                  }`}
                >
                  RH
                </button>
                <ConditionSelect name={e.name} value={e.condition} onChange={(c) => onCondition(e.key, c)} />
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onQuantity(e.key, e.quantity - 1)}
                    aria-label={`${e.name}: eine weniger`}
                    className="rounded p-1 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-700"
                  >
                    <MinusIcon className="h-4 w-4" />
                  </button>
                  <span className="w-6 text-center text-sm tabular-nums text-gray-900 dark:text-gray-100">{e.quantity}</span>
                  <button
                    type="button"
                    onClick={() => onQuantity(e.key, e.quantity + 1)}
                    aria-label={`${e.name}: eine mehr`}
                    className="rounded p-1 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-700"
                  >
                    <PlusIcon className="h-4 w-4" />
                  </button>
                </div>
                <div className="w-24 flex-shrink-0 text-right tabular-nums text-gray-900 dark:text-gray-100">
                  <SortPriceField entry={e} basis={basis} onOwnPrice={onOwnPrice} />
                  {e.quantity > 1 && price !== null && (
                    <div className="text-xs text-gray-500 dark:text-gray-400">Summe {formatEur(price * e.quantity)}</div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onRemove(e.key)}
                  aria-label={`${e.name} aus dem Sichten-Stapel entfernen`}
                  className="rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-red-600 dark:hover:bg-gray-700"
                >
                  <XMarkIcon className="h-4 w-4" />
                </button>
              </li>
            );
          }}
        />
        </>
      )}

      <SortStackImport stackCards={totals.valuable.cards + totals.bulk.cards + totals.unpriced} onImport={importCsv}>
        <button type="button" onClick={exportCsv} disabled={stack.length === 0} className={secondaryButtonSmallClass}>
          <ArrowDownTrayIcon className="h-4 w-4" aria-hidden="true" /> Als CSV exportieren
        </button>
        <div className="ml-auto">
          {confirmClear ? (
            <span className="inline-flex items-center gap-2 text-sm">
              <span className="text-gray-600 dark:text-gray-300">Sichten-Stapel wirklich leeren?</span>
              <button
                type="button"
                onClick={() => {
                  onClear();
                  setConfirmClear(false);
                }}
                className="font-medium text-red-600 hover:underline dark:text-red-400"
              >
                Leeren
              </button>
              <button type="button" onClick={() => setConfirmClear(false)} className="text-gray-500 hover:underline">
                Abbrechen
              </button>
            </span>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              disabled={stack.length === 0}
              className={secondaryButtonSmallClass}
            >
              <TrashIcon className="h-4 w-4" aria-hidden="true" /> Leeren
            </button>
          )}
        </div>
      </SortStackImport>
      <p className="px-4 pb-3 text-xs text-gray-500 dark:text-gray-400">
        Sichten ändert deine Sammlung nicht. Es zählt{' '}
        {basis === 'low' ? 'das günstigste Cardmarket-Angebot („ab“)' : 'der Cardmarket-Schnitt der letzten 30 Tage'} über
        alle Sprachen und Zustände (
        <Link to="/settings" className="text-pokemon-blue hover:underline dark:text-blue-300">
          ändern
        </Link>
        ), der andere Wert steht klein darunter. Klick auf einen Preis trägt einen eigenen ein; leer gelassen gilt
        wieder der Cardmarket-Preis. Die Grenze selbst zählt schon als „lohnt sich“.
      </p>
      {meta && stack.some((e) => e.lang !== 'ja') && (
        <p className="px-4 pb-3 text-xs text-gray-500 dark:text-gray-400">
          „Meta“ zeigt, in wie vielen Turnierdecks eine Karte steckt (ab {formatShare(META_MIN_SHARE)}, nur deutsche und englische Karten).
          Grundlage: {meta.decks.toLocaleString('de-DE')} Decklisten aus {meta.tournaments} Turnieren der letzten drei Wochen
          von Limitless, Stand {new Date(meta.at).toLocaleDateString('de-DE')}.
        </p>
      )}
    </section>
  );
};

export default SortStack;
