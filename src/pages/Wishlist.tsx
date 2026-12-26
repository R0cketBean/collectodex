import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowTopRightOnSquareIcon, CheckIcon, HeartIcon, XMarkIcon } from '@heroicons/react/24/outline';
import CatalogCardDialog from '../components/catalog/CatalogCardDialog';
import FallbackImage from '../components/catalog/FallbackImage';
import EmptyState from '../components/common/EmptyState';
import StackToolbar from '../components/scanner/StackToolbar';
import { useCategoriesData, useCollectionActions, useItemsData } from '../context/CollectionContext';
import { useFeedback } from '../context/FeedbackContext';
import { useAddCatalogCard } from '../hooks/useAddCatalogCard';
import { useCatalogOwned } from '../hooks/useCatalogOwned';
import { useCatalogSettings } from '../hooks/useCatalogSettings';
import { useStackView } from '../hooks/useStackView';
import { updateWishlist, useWishlist } from '../hooks/useWishlist';
import { useWishActions } from '../hooks/useWishActions';
import {
  cardmarketProductUrl,
  catalogCardImageSources,
  fetchCard,
  formatEur,
  mapLimit,
  summarizePricing,
  type PriceSummary,
} from '../services/tcgdex';
import { cardOwnership, catalogSetKey, linkedItemsByCard } from '../utils/catalogOwnership';
import { buildCardmarketFilter } from '../utils/catalogSettings';
import { primaryButtonClass, secondaryButtonSmallClass, selectClass } from '../utils/formStyles';
import PageHeader from '../mobile/PageHeader';
import ScrollTools from '../mobile/ScrollTools';
import { isMobileApp } from '../utils/platform';
import { openExternal } from '../utils/openExternal';
import type { StackEntry } from '../utils/scanStack';
import { parseThreshold } from '../utils/sortStack';
import type { StackSortKey } from '../utils/stackView';
import { isTargetHit, setWishTarget, wishEntries, wishKey, wishPrice, type Wish } from '../utils/wishlist';

// Wunschliste (#139): Karten aus dem Katalog, die man gern hätte, mit
// aktuellem Preis und freiwilligem Zielpreis. Preise lädt die Seite beim
// Öffnen (12 h Zwischenspeicher im Katalogdienst).

const LANG_LABEL = { de: 'DE', en: 'EN', ja: 'JP' } as const;
const SORT_KEYS: StackSortKey[] = ['scanned', 'price', 'set', 'name', 'language'];

const toText = (v: number | undefined) => (v === undefined ? '' : v.toFixed(2).replace('.', ','));

/** Zielpreis: übernimmt beim Verlassen oder mit Enter; leer heißt „kein Ziel“. */
const TargetField: React.FC<{ wish: Wish; onChange: (target: number | null) => void }> = ({ wish, onChange }) => {
  const [text, setText] = useState(() => toText(wish.targetPrice));
  useEffect(() => setText(toText(wish.targetPrice)), [wish.targetPrice]);
  const commit = () => {
    const value = text.trim() === '' ? null : parseThreshold(text);
    if (text.trim() !== '' && !value) setText(toText(wish.targetPrice));
    else if ((value ?? undefined) !== wish.targetPrice) onChange(value);
  };
  return (
    <label className="flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400">
      Ziel
      <input
        value={text}
        inputMode="decimal"
        placeholder="–"
        aria-label={`${wish.name}: Zielpreis in Euro`}
        onChange={(e) => setText(e.target.value)}
        onFocus={(e) => e.target.select()}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        className="w-20 rounded border border-gray-300 bg-white px-2 py-1 text-right text-sm tabular-nums text-gray-900 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100"
      />
      €
    </label>
  );
};

const Wishlist: React.FC = () => {
  const wishlist = useWishlist();
  const wishes = useWishActions();
  const items = useItemsData();
  const categories = useCategoriesData();
  const owned = useCatalogOwned();
  const settings = useCatalogSettings();
  const { deleteItem } = useCollectionActions();
  const addCatalogCard = useAddCatalogCard();
  const { notify } = useFeedback();

  // Nach Karte und Sprache; `null`: ließ sich nicht laden.
  const [prices, setPrices] = useState<Record<string, PriceSummary | null>>({});
  const cardKey = (e: Pick<Wish, 'lang' | 'cardId'>) => `${e.lang}:${e.cardId}`;
  const cardKeys = [...new Set(wishlist.map(cardKey))].sort().join('|');
  useEffect(() => {
    let alive = true;
    const missing = new Map(wishlist.filter((w) => !(cardKey(w) in prices)).map((w) => [cardKey(w), w] as const));
    void mapLimit([...missing], 6, async ([key, w]) => {
      if (!alive) return;
      const summary = await fetchCard(w.cardId, undefined, w.lang).then(summarizePricing, () => null);
      if (alive) setPrices((prev) => ({ ...prev, [key]: summary }));
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardKeys]);

  const priceOf = (e: Pick<Wish, 'lang' | 'cardId' | 'variant'>) => wishPrice(prices[cardKey(e)], e.variant);
  const byKey = useMemo(() => new Map(wishlist.map((w) => [wishKey(w), w])), [wishlist]);
  const entries = useMemo(() => wishEntries(wishlist), [wishlist]);
  const view = useStackView(entries, priceOf, 'collectodex_wishlist_order', { key: 'scanned', direction: 'desc' });
  const isHit = (e: StackEntry) => isTargetHit(byKey.get(e.key) ?? {}, priceOf(e));
  // Erreichte Zielpreise zuerst, sonst gilt die gewählte Sortierung.
  const shown = [...view.shown.filter(isHit), ...view.shown.filter((e) => !isHit(e))];

  const linked = useMemo(() => {
    const sets = new Map(wishlist.map((w) => [catalogSetKey(w.setId, w.lang), w]));
    return Object.fromEntries([...sets].map(([key, w]) => [key, linkedItemsByCard(items, w.setId, w.lang)]));
  }, [wishlist, items]);
  const alreadyOwned = (w: Wish) => {
    const key = catalogSetKey(w.setId, w.lang);
    return cardOwnership(owned[key]?.[w.cardId], linked[key]?.[w.cardId]).variants.includes(w.variant);
  };

  const targets = categories.filter((c) => Array.isArray(c.attributes) && c.attributes.length > 0);
  const [targetId, setTargetId] = useState('');
  const target = targets.find((c) => c.id === targetId) ?? targets.find((c) => c.id === 'singles') ?? targets[0];
  const [busy, setBusy] = useState<string | null>(null);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const open = openKey ? byKey.get(openKey) : undefined;
  // In der Ansicht von der Wunschliste genommen: geschlossen bleiben, auch nach „Rückgängig“.
  useEffect(() => {
    if (openKey && !byKey.has(openKey)) setOpenKey(null);
  }, [openKey, byKey]);

  const gotIt = async (wish: Wish) => {
    if (!target || busy) return;
    const key = wishKey(wish);
    setBusy(key);
    try {
      const price = prices[cardKey(wish)] ?? null;
      const itemId = await addCatalogCard({
        category: target,
        card: { id: wish.cardId, localId: wish.localId, name: wish.name, image: wish.image },
        setId: wish.setId,
        setName: wish.setName,
        lang: wish.lang,
        variant: wish.variant,
        price,
        strictLanguage: true,
      });
      const undoWish = wishes.take([key]);
      notify(`„${wish.name}“ in „${target.name}“ übernommen und von der Wunschliste gestrichen`, {
        undo: () => {
          deleteItem(itemId);
          undoWish();
        },
      });
    } catch {
      notify(`„${wish.name}“ konnte nicht übernommen werden`, { kind: 'error' });
    } finally {
      setBusy(null);
    }
  };

  const total = wishlist.reduce((sum, w) => sum + (priceOf(w) ?? 0), 0);
  const loading = wishlist.filter((w) => !(cardKey(w) in prices)).length;
  const unpriced = wishlist.filter((w) => cardKey(w) in prices && priceOf(w) === null).length;
  const hits = entries.filter(isHit).length;

  return (
    <div className={isMobileApp() ? '' : 'py-6'}>
      <div className={isMobileApp() ? 'px-2' : 'max-w-6xl mx-auto px-4 sm:px-6 md:px-8'}>
        {isMobileApp() ? <PageHeader title="Wunschliste" back="/sammlung" /> : <h1 className="text-2xl font-semibold text-gray-900 dark:text-gray-100">Wunschliste</h1>}
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          Karten, die du gern hättest. Trägst du einen Zielpreis ein, rückt die Karte nach oben, sobald der
          30-Tage-Schnitt ihn erreicht.
        </p>

        {wishlist.length === 0 ? (
          <EmptyState
            className="mt-6"
            icon={HeartIcon}
            title="Noch keine Wünsche"
            actions={
              <Link to="/katalog" className={primaryButtonClass}>
                Zum Kartenkatalog
              </Link>
            }
          >
            {isMobileApp() ? 'Tippe' : 'Klicke'} im Kartenkatalog auf das Herz einer Karte, die dir gefällt.
          </EmptyState>
        ) : (
          <section aria-label="Wunschliste" className="mt-4 rounded-lg bg-white shadow dark:bg-gray-800">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 px-4 py-3 dark:border-gray-700">
              <div>
                <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                  {wishlist.length} {wishlist.length === 1 ? 'Wunsch' : 'Wünsche'}
                </h2>
                {hits > 0 && (
                  <p className="text-sm font-medium text-green-700 dark:text-green-300">
                    {hits === 1 ? '1 Karte hat' : `${hits} Karten haben`} den Zielpreis erreicht
                  </p>
                )}
              </div>
              <div className="text-right">
                <div className="text-lg font-semibold tabular-nums text-gray-900 dark:text-gray-100">{formatEur(total)}</div>
                <div className="text-xs text-gray-500 dark:text-gray-400">
                  Ø 30 Tage
                  {loading > 0 ? ` · ${loading} werden geladen` : ''}
                  {unpriced > 0 ? ` · ${unpriced} ohne Preis` : ''}
                </div>
              </div>
            </div>

            <StackToolbar
              stack={entries}
              shown={shown}
              filter={view.filter}
              onFilter={view.setFilter}
              sort={view.sort}
              onSort={view.setSort}
              priceOf={priceOf}
              searchLabel="In der Wunschliste suchen"
              sortKeys={SORT_KEYS}
              scannedLabel="Zuletzt hinzugefügt"
            />

            {isMobileApp() && <ScrollTools />}
            <ul className="divide-y divide-gray-100 dark:divide-gray-700">
              {shown.map((e) => {
                const wish = byKey.get(e.key);
                if (!wish) return null;
                const summary = prices[cardKey(wish)];
                const price = priceOf(wish);
                const hit = isHit(e);
                return (
                  <li key={e.key} className={`flex flex-wrap items-center gap-3 px-4 py-2 ${hit ? 'bg-green-50 dark:bg-green-900/20' : ''}`}>
                    <button
                      type="button"
                      onClick={() => setOpenKey(e.key)}
                      aria-label={`${wish.name} ansehen`}
                      className="relative aspect-[5/7] w-14 flex-shrink-0 overflow-hidden rounded bg-gray-100 dark:bg-gray-900"
                    >
                      <FallbackImage
                        sources={catalogCardImageSources(wish.lang, { localId: wish.localId, image: wish.image }, wish.setId, 'low')}
                        alt=""
                        loading="lazy"
                        showLanguageBadge={wish.lang !== 'en'}
                        className="h-full w-full object-contain"
                      />
                    </button>
                    <div className="min-w-0 flex-1 basis-40">
                      <button
                        type="button"
                        onClick={() => setOpenKey(e.key)}
                        className="block max-w-full truncate text-left text-sm font-medium text-gray-900 hover:underline dark:text-gray-100"
                      >
                        {wish.name}
                      </button>
                      <div className="truncate text-xs text-gray-500 dark:text-gray-400">
                        {LANG_LABEL[wish.lang]} · {wish.setName} · {wish.localId}
                        {wish.variant === 'reverse' ? ' · Reverse Holo' : ''}
                      </div>
                      {hit && (
                        <span className="mt-1 inline-block rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-800 dark:bg-green-900/50 dark:text-green-200">
                          Zielpreis erreicht
                        </span>
                      )}
                      {alreadyOwned(wish) && (
                        <span className="mt-1 inline-block text-xs text-gray-500 dark:text-gray-400">
                          Schon in deiner Sammlung
                        </span>
                      )}
                    </div>
                    <TargetField wish={wish} onChange={(value) => updateWishlist((list) => setWishTarget(list, e.key, value))} />
                    <div className="w-24 text-right text-sm font-medium tabular-nums text-gray-900 dark:text-gray-100">
                      {summary === undefined ? '…' : price === null ? (
                        <span className="text-xs font-normal text-gray-500 dark:text-gray-400">
                          {summary === null ? 'nicht ladbar' : 'kein Preis'}
                        </span>
                      ) : (
                        formatEur(price)
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        openExternal(
                          cardmarketProductUrl(summary?.idProduct, wish.name, buildCardmarketFilter(settings, wish.lang, true, wish.variant))
                        )
                      }
                      aria-label={`${wish.name} auf Cardmarket öffnen`}
                      title="Auf Cardmarket öffnen"
                      className="rounded p-1.5 text-gray-500 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-700"
                    >
                      <ArrowTopRightOnSquareIcon className="h-5 w-5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void gotIt(wish)}
                      disabled={!target || busy !== null || summary === undefined}
                      className={secondaryButtonSmallClass}
                    >
                      <CheckIcon className="mr-1 h-4 w-4" aria-hidden="true" />
                      Habe ich jetzt
                    </button>
                    <button
                      type="button"
                      onClick={() => wishes.remove([wish])}
                      aria-label={`${wish.name} von der Wunschliste nehmen`}
                      className="rounded p-1 text-gray-400 hover:text-red-600 dark:hover:text-red-400"
                    >
                      <XMarkIcon className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>

            <div className="flex flex-wrap items-center gap-2 border-t border-gray-200 px-4 py-3 text-xs text-gray-500 dark:border-gray-700 dark:text-gray-400">
              {targets.length > 1 && target && (
                <label className="flex items-center gap-2">
                  „Habe ich jetzt“ legt die Karte ab in
                  <select
                    value={target.id}
                    onChange={(e) => setTargetId(e.target.value)}
                    className={`${selectClass} w-auto py-1 text-sm`}
                  >
                    {targets.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <span>Preise von Cardmarket über alle Sprachen und Zustände, der Zielpreis ist also ein Anhaltspunkt.</span>
            </div>
          </section>
        )}
      </div>

      {open && (
        <CatalogCardDialog
          card={{ id: open.cardId, localId: open.localId, name: open.name, image: open.image }}
          setId={open.setId}
          setName={open.setName}
          lang={open.lang}
          initialVariant={open.variant}
          strictLanguage
          onAdded={() => setOpenKey(null)}
          onClose={() => setOpenKey(null)}
        />
      )}
    </div>
  );
};

export default Wishlist;
