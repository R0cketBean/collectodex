import React, { useEffect, useState } from 'react';
import { ArrowPathIcon, CheckBadgeIcon, ExclamationTriangleIcon, PlusIcon, ViewfinderCircleIcon } from '@heroicons/react/24/outline';
import FallbackImage from '../catalog/FallbackImage';
import { catalogCardImageSources, englishCardImageBase, fetchCard, formatEur, summarizePricing, type PriceSummary } from '../../services/tcgdex';
import type { CatalogLang } from '../../types/models';
import type { RankedCandidate } from '../../utils/cardScan';
import { basisPrice, SORT_PRICE_LABEL } from '../../utils/sortStack';

// iPhone: Ergebnis des letzten Scans in einer festen Zeile direkt unter dem
// Kamerabild. So ist ohne Scrollen zu sehen, ob der Scan geklappt hat. Die Zeile
// ist immer gleich hoch, damit darunter nichts springt.

interface ScanStripProps {
  best: RankedCandidate | undefined;
  confident: boolean;
  lang: CatalogLang;
  reverse: boolean;
  /** Läuft gerade ein Scan? Das vorige Ergebnis bleibt solange stehen. */
  busyText: string | null;
  /** Das Ergebnis gehört schon zur neuen Suche und ist noch nicht da. */
  locked: boolean;
  /** Die letzte Aufnahme war nicht lesbar; `best` ist noch die vorige Karte. */
  unreadable: boolean;
  /** Suche beendet (auch ohne Treffer). */
  searched: boolean;
  error: string | null;
  /** Was zu tun ist, solange noch nichts gescannt wurde. */
  idleText: string;
  /** Zusatz aus dem Stapel, z. B. „jetzt 2× im Stapel“. */
  note: string | null;
  onOpen: (candidate: RankedCandidate) => void;
  onAddToStack?: (candidate: RankedCandidate) => void;
  stackCount: number;
}

const ScanStrip: React.FC<ScanStripProps> = ({
  best,
  confident,
  lang,
  reverse,
  busyText,
  locked,
  unreadable,
  searched,
  error,
  idleText,
  note,
  onOpen,
  onAddToStack,
  stackCount,
}) => {
  const [loaded, setLoaded] = useState<{ id: string; price: PriceSummary | null } | null>(null);
  const cardId = best?.cardId;
  useEffect(() => {
    if (!cardId) return;
    const controller = new AbortController();
    void fetchCard(cardId, controller.signal, lang)
      .catch(() => null)
      .then((detail) => {
        if (!controller.signal.aborted) setLoaded({ id: `${lang}|${cardId}`, price: detail ? summarizePricing(detail) : null });
      });
    return () => controller.abort();
  }, [cardId, lang]);

  const frame = 'flex min-h-[5.5rem] items-center gap-3 rounded-xl border-2 p-2';

  if (!best || error) {
    const [title, text] = error
      ? ['Das hat nicht geklappt', error]
      : busyText
        ? [busyText, 'Karte noch kurz im Rahmen lassen']
        : unreadable
          ? ['Keine Karte erkannt', 'Karte ganz in den Rahmen halten']
          : searched
            ? ['Karte nicht gefunden', 'Noch einmal scannen oder unten die Angaben korrigieren']
            : ['Bereit', idleText];
    const warn = !busyText && (Boolean(error) || unreadable || searched);
    const Icon = busyText && !error ? ArrowPathIcon : warn ? ExclamationTriangleIcon : ViewfinderCircleIcon;
    return (
      <div
        role="status"
        className={`${frame} px-3 ${
          warn
            ? 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-700 dark:bg-amber-900/30 dark:text-amber-100'
            : 'border-gray-200 bg-white text-gray-700 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200'
        }`}
      >
        <Icon className={`h-7 w-7 flex-shrink-0 ${busyText && !error ? 'animate-spin' : ''}`} aria-hidden="true" />
        <div className="min-w-0">
          <div className="font-semibold">{title}</div>
          <div className="text-sm opacity-80">{text}</div>
        </div>
      </div>
    );
  }

  const price = loaded?.id === `${lang}|${best.cardId}` ? loaded.price : undefined;
  // Beim Sammeln zählt das günstigste Angebot („ab“); ohne Angebot der Trend.
  const shown = price ? basisPrice(price, reverse ? 'reverse' : 'normal', 'low') : null;
  const sure = confident && !unreadable;
  const status = busyText ?? (unreadable ? 'Nicht lesbar – noch die vorige Karte' : note ?? (confident ? 'Erkannt' : 'Bitte prüfen'));
  const StatusIcon = busyText ? ArrowPathIcon : sure ? CheckBadgeIcon : ExclamationTriangleIcon;

  return (
    <div
      className={`relative ${frame} ${
        sure
          ? 'border-green-500 bg-green-50 dark:border-green-600 dark:bg-green-900/30'
          : 'border-amber-300 bg-amber-50 dark:border-amber-700 dark:bg-amber-900/30'
      }`}
    >
      <button
        type="button"
        disabled={locked}
        onClick={() => onOpen(best)}
        aria-label={`${best.name} öffnen`}
        className={`flex min-w-0 flex-1 items-center gap-3 text-left ${unreadable || locked ? 'opacity-60' : ''}`}
      >
        <span className="relative block aspect-[5/7] w-12 flex-shrink-0 overflow-hidden rounded bg-gray-100 dark:bg-gray-900">
          <FallbackImage
            sources={catalogCardImageSources(lang, best, best.setId, 'low', englishCardImageBase(best.serieId, best.setId, best.localId))}
            alt=""
            className="h-full w-full object-contain"
          />
        </span>
        <span className="min-w-0 flex-1">
          <span
            role="status"
            className={`flex items-center gap-1 text-xs font-semibold ${sure ? 'text-green-700 dark:text-green-300' : 'text-amber-800 dark:text-amber-200'}`}
          >
            <StatusIcon className={`h-4 w-4 flex-shrink-0 ${busyText ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span className="truncate">{status}</span>
          </span>
          <span className="block truncate font-semibold text-gray-900 dark:text-gray-100">{best.name}</span>
          <span className="block truncate text-xs text-gray-600 dark:text-gray-300">
            {best.localId}
            {best.official && /^\d+$/.test(best.localId) ? `/${best.official}` : ''} · {best.setName}
          </span>
        </span>
        <span className="flex-shrink-0 text-right tabular-nums">
          <span className="block text-xs text-gray-500 dark:text-gray-400">{shown ? SORT_PRICE_LABEL[shown.source] : 'Preis'}</span>
          <span className="block font-semibold text-gray-900 dark:text-gray-100">
            {price === undefined ? '…' : shown ? formatEur(shown.value) : '–'}
          </span>
        </span>
      </button>
      {onAddToStack && (
        <button
          type="button"
          disabled={locked}
          onClick={() => onAddToStack(best)}
          aria-label={stackCount > 0 ? `${stackCount}× im Stapel, noch eine hinzufügen` : 'Zum Stapel'}
          className={`inline-flex h-11 min-w-[2.75rem] flex-shrink-0 items-center justify-center gap-0.5 rounded-lg px-2 text-sm font-semibold text-white ${
            stackCount > 0 ? 'bg-green-600' : 'bg-pokemon-blue'
          }`}
        >
          {stackCount > 0 && `${stackCount}×`}
          <PlusIcon className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
};

export default ScanStrip;
