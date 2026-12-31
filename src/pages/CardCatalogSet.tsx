import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeftIcon, CheckIcon, HeartIcon, MagnifyingGlassIcon } from '@heroicons/react/24/outline';
import { HeartIcon as HeartSolidIcon } from '@heroicons/react/24/solid';
import { useCollectionActions, useItemsData } from '../context/CollectionContext';
import { toggleCatalogOwned, useCatalogOwned } from '../hooks/useCatalogOwned';
import { useWishActions } from '../hooks/useWishActions';
import { useWishlist } from '../hooks/useWishlist';
import type { CatalogLang, CatalogVariant } from '../types/models';
import {
  cardOwnership,
  catalogSetKey,
  linkedItemsByCard,
  summarizeSetOwnership,
} from '../utils/catalogOwnership';
import FallbackImage from '../components/catalog/FallbackImage';
import CatalogCardDialog from '../components/catalog/CatalogCardDialog';
import {
  catalogCardImageSources,
  isCatalogLang,
  fetchEnglishCardImages,
  fetchSet,
  formatEur,
  loadSetCards,
  normalizeSearch,
  sumSetValue,
  setLogoSources,
  summarizePricing,
  type CardBrief,
  type CardDetail,
  type SetDetail,
} from '../services/tcgdex';
import PageHeader, { useGoBack } from '../mobile/PageHeader';
import ScrollTools from '../mobile/ScrollTools';
import { useSwipeSideways } from '../mobile/useSwipe';
import { isMobileApp } from '../utils/platform';
import { inputClass, selectClass } from '../utils/formStyles';
import { wishedVariants } from '../utils/wishlist';

type SortKey = 'number' | 'price-desc' | 'price-asc' | 'name';
type OwnedFilter = 'all' | 'owned' | 'missing';

// Kartennummern wie "001", "TG05", "SV049" natürlich sortieren.
const compareLocalId = (a: string, b: string) =>
  a.localeCompare(b, 'de', { numeric: true, sensitivity: 'base' });

// Der Schlüssel sorgt dafür, dass Suche, Sortierung und Detailansicht beim
// Wechsel auf ein anderes Set zurückgesetzt werden.
const CardCatalogSetRoute: React.FC = () => {
  const { setId = '', lang: langParam } = useParams();
  const lang: CatalogLang = isCatalogLang(langParam) ? langParam : 'de';
  return <CardCatalogSet key={`${lang}:${setId}`} setId={setId} lang={lang} />;
};

const CardCatalogSet: React.FC<{ setId: string; lang: CatalogLang }> = ({ setId, lang }) => {
  // Besitz wird je Sprache geführt: deutsche und englische Sets teilen ihre Kennungen.
  const setKey = catalogSetKey(setId, lang);
  const [set, setSet] = useState<SetDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [details, setDetails] = useState<Record<string, CardDetail>>({});
  // Englische Bilder nach Kartennummer, als Ersatz für fehlende deutsche.
  const [englishImages, setEnglishImages] = useState<Record<string, string>>({});
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<SortKey>('number');
  const [selected, setSelected] = useState<CardBrief | null>(null);
  const [ownedFilter, setOwnedFilter] = useState<OwnedFilter>('all');

  const items = useItemsData();
  const { calculateItemValue } = useCollectionActions();
  const checked = useCatalogOwned()[setKey];
  const linked = useMemo(() => linkedItemsByCard(items, setId, lang), [items, setId, lang]);
  const wishlist = useWishlist();
  const wishes = useWishActions();
  // Herz im Raster: ein Klick wünscht die normale Fassung, ein zweiter nimmt alle Fassungen herunter.
  const toggleWish = (card: CardBrief, wished: CatalogVariant[]) => {
    const wish = {
      cardId: card.id,
      setId,
      setName: set?.name ?? setId,
      localId: card.localId,
      name: card.name,
      ...(card.image ? { image: card.image } : {}),
      lang,
    };
    if (wished.length > 0) wishes.remove(wished.map((variant) => ({ ...wish, variant })));
    else wishes.add({ ...wish, variant: 'normal' });
  };
  const ownershipOf = (cardId: string) => cardOwnership(checked?.[cardId], linked[cardId]);

  // Set laden, danach die Kartendetails (Preise) nach und nach.
  useEffect(() => {
    const controller = new AbortController();
    setSet(null);
    setDetails({});
    setEnglishImages({});
    setError(null);
    // Englische Ersatzbilder braucht nur der deutsche Katalog.
    void (lang === 'de' ? fetchEnglishCardImages(setId) : Promise.resolve({})).then(
      (images) => !controller.signal.aborted && setEnglishImages(images)
    );
    fetchSet(setId, lang)
      .then((data) => {
        if (controller.signal.aborted) return;
        setSet(data);
        void loadSetCards(
          data.cards,
          (card) => setDetails((prev) => ({ ...prev, [card.id]: card })),
          controller.signal,
          lang
        );
      })
      .catch(() => !controller.signal.aborted && setError('Das Set konnte nicht geladen werden.'));
    return () => controller.abort();
  }, [setId, lang]);

  // Vom Kartenscanner (#168): „?karte=<id>“ öffnet die Karte direkt, sobald das
  // Set geladen ist; „&variante=reverse“ wählt Reverse Holo vor (#169). Die
  // Parameter werden danach entfernt, damit „Zurück“ und ein erneutes Laden
  // die Ansicht nicht wieder öffnen.
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedCard = searchParams.get('karte');
  const [presetVariant, setPresetVariant] = useState<CatalogVariant>('normal');
  useEffect(() => {
    if (!set || !requestedCard) return;
    const card = set.cards.find((c) => c.id === requestedCard);
    if (card) {
      setPresetVariant(searchParams.get('variante') === 'reverse' ? 'reverse' : 'normal');
      setSelected(card);
    }
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete('karte');
      next.delete('variante');
      return next;
    }, { replace: true });
  }, [set, requestedCard, searchParams, setSearchParams]);

  const closeSelected = useCallback(() => {
    setSelected(null);
    setPresetVariant('normal');
  }, []);

  const loadedCount = Object.keys(details).length;
  const cardTotal = set?.cards.length ?? 0;
  const setValue = useMemo(() => sumSetValue(Object.values(details)), [details]);

  // Bestand: Haken und verknüpfte Einträge, Wert daraus errechnet.
  const ownership = useMemo(
    () =>
      summarizeSetOwnership(
        (set?.cards ?? []).map((c) => {
          const detail = details[c.id];
          if (!detail) return { id: c.id };
          const p = summarizePricing(detail);
          return {
            id: c.id,
            // Japanische Sets haben keine Reverse-Holo-Fassungen; TCGdex kennzeichnet sie dort trotzdem.
            price: {
              trend: p.trend,
              reverseTrend: p.reverseTrend,
              hasReverse: lang !== 'ja' && Boolean(detail.variants?.reverse),
            },
          };
        }),
        checked,
        linked,
        (item) => {
          const total = calculateItemValue(item).totalValue;
          return typeof total === 'number' && Number.isFinite(total) ? total : 0;
        }
      ),
    // calculateItemValue ist referenz-stabil (Actions-Context).
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [set, details, checked, linked, lang]
  );

  const visibleCards = useMemo(() => {
    if (!set) return [];
    const q = normalizeSearch(query);
    const list = set.cards.filter((c) => {
      if (ownedFilter !== 'all') {
        const has = cardOwnership(checked?.[c.id], linked[c.id]).variants.length > 0;
        if (has !== (ownedFilter === 'owned')) return false;
      }
      return (
        !q ||
        normalizeSearch(c.name).includes(q) ||
        normalizeSearch(c.localId).includes(q) ||
        normalizeSearch(details[c.id]?.rarity ?? '').includes(q)
      );
    });
    const price = (c: CardBrief) => summarizePricing(details[c.id] ?? {}).trend;
    list.sort((a, b) => {
      if (sort === 'name') return a.name.localeCompare(b.name, 'de');
      if (sort === 'price-desc' || sort === 'price-asc') {
        const pa = price(a);
        const pb = price(b);
        // Karten ohne (noch geladenen) Preis ans Ende.
        if (pa === null && pb === null) return compareLocalId(a.localId, b.localId);
        if (pa === null) return 1;
        if (pb === null) return -1;
        return sort === 'price-desc' ? pb - pa : pa - pb;
      }
      return compareLocalId(a.localId, b.localId);
    });
    return list;
  }, [set, details, query, sort, ownedFilter, checked, linked]);

  // iPhone: seitlich wischen schließt das Set.
  const page = useRef<HTMLDivElement>(null);
  useSwipeSideways(page, useGoBack('/katalog'), mobile);

  if (error) {
    return (
      <div className="py-6 max-w-7xl mx-auto px-4 sm:px-6 md:px-8">
        {mobile ? <PageHeader title="Set" back="/katalog" /> : <BackLink />}
        <p className="mt-6 rounded-lg bg-red-50 dark:bg-red-900/30 p-4 text-sm text-red-700 dark:text-red-300">{error}</p>
      </div>
    );
  }

  const selectedDetail = selected ? details[selected.id] : undefined;

  // Suche und Sortierung; am iPhone auch beim Scrollen über den Filterknopf erreichbar.
  const filters = (
    <div className={mobile ? 'mt-3 grid grid-cols-2 gap-2' : 'mt-6 flex flex-col sm:flex-row gap-3'}>
      <div className={`relative ${mobile ? 'col-span-2' : 'flex-1'}`}>
        <MagnifyingGlassIcon className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-gray-400" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Name, Nummer oder Seltenheit…"
          aria-label="Karte suchen"
          className={`${inputClass} pl-10`}
        />
      </div>
      <select
        value={ownedFilter}
        onChange={(e) => setOwnedFilter(e.target.value as OwnedFilter)}
        aria-label="Bestand filtern"
        className={`${selectClass} sm:w-auto`}
      >
        <option value="all">Alle Karten</option>
        <option value="owned">Vorhanden</option>
        <option value="missing">Fehlt mir</option>
      </select>
      <select
        value={sort}
        onChange={(e) => setSort(e.target.value as SortKey)}
        aria-label="Sortierung"
        className={`${selectClass} sm:w-auto`}
      >
        <option value="number">Nach Nummer</option>
        <option value="price-desc">Teuerste zuerst</option>
        <option value="price-asc">Günstigste zuerst</option>
        <option value="name">Nach Name</option>
      </select>
    </div>
  );

  return (
    <div ref={page} className={mobile ? '' : 'py-6'}>
      <div className={mobile ? 'px-2' : 'max-w-7xl mx-auto px-4 sm:px-6 md:px-8'}>
        {mobile ? (
          <PageHeader
            title={set?.name ?? 'Set wird geladen…'}
            subtitle={
              set && (
                <>
                  {set.originalName && <span lang="ja">{set.originalName} · </span>}
                  {set.serie?.name}
                  {set.releaseDate && ` · ${set.releaseDate.slice(0, 4)}`}
                </>
              )
            }
            back="/katalog"
          />
        ) : (
          <BackLink />
        )}

        {/* Kopf mit Setwert; am iPhone mit dem Bestand in einem Feld, damit die Karten bald kommen. */}
        {mobile ? (
          <div className="rounded-2xl bg-white p-4 shadow-sm dark:bg-gray-800">
            <div className="flex items-center gap-4">
              {set && (
                <FallbackImage sources={setLogoSources(set, set.serie?.id, lang)} alt="" className="h-12 max-w-[6rem] object-contain" />
              )}
              <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm tabular-nums text-gray-900 dark:text-gray-100">
              <span className="font-semibold">
                {ownership.ownedCards} von {ownership.total || cardTotal} Karten
              </span>
              <span className="text-gray-500 dark:text-gray-400">
                {ownership.complete
                  ? 'Master Set vollständig'
                  : ownership.reverseTotal > 0 && `Reverse ${ownership.reverseOwned} von ${ownership.reverseTotal}`}
              </span>
            </div>
            <div
              className="mt-1.5 h-2 overflow-hidden rounded-full bg-gray-200 dark:bg-gray-700"
              role="progressbar"
              aria-label="Fortschritt im Set"
              aria-valuemin={0}
              aria-valuemax={ownership.total}
              aria-valuenow={ownership.ownedCards}
            >
              <div
                className="h-full rounded-full bg-green-500 transition-all"
                style={{ width: `${ownership.total ? (ownership.ownedCards / ownership.total) * 100 : 0}%` }}
              />
            </div>
              </div>
            </div>
            <dl className="mt-3 flex justify-between gap-3 text-sm">
              <div>
                <dt className="text-gray-500 dark:text-gray-400">Deine Karten</dt>
                <dd className="font-semibold tabular-nums text-gray-900 dark:text-gray-100">
                  {formatEur(ownership.entryValue + ownership.catalogValue)}
                </dd>
              </div>
              <div className="text-right">
                <dt className="text-gray-500 dark:text-gray-400">
                  {loadedCount < cardTotal ? `Setwert (${loadedCount} von ${cardTotal} geladen)` : 'Setwert (Trend)'}
                </dt>
                <dd className="font-semibold tabular-nums text-gray-900 dark:text-gray-100">{formatEur(setValue.total)}</dd>
              </div>
            </dl>
          </div>
        ) : (
        <div className="mt-4 bg-white dark:bg-gray-800 rounded-lg shadow p-4 sm:p-6 flex flex-col md:flex-row md:items-center gap-4">
          {set && (
            <FallbackImage
              sources={setLogoSources(set, set.serie?.id, lang)}
              alt=""
              className="h-16 max-w-[12rem] object-contain"
            />
          )}
          <div className="flex-1 min-w-0">
            <h1 className="text-2xl font-semibold text-gray-900 dark:text-gray-100 break-words">
              {set?.name ?? 'Set wird geladen…'}
            </h1>
            {set && (
              <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                {set.originalName && <span lang="ja">{set.originalName} · </span>}
                {set.serie?.name}
                {set.releaseDate && ` · erschienen ${new Date(set.releaseDate).toLocaleDateString('de-DE')}`}
                {` · ${set.cardCount.total} Karten`}
                {set.cardCount.total !== set.cardCount.official && ` (${set.cardCount.official} offiziell)`}
              </p>
            )}
          </div>
          <div className="md:text-right">
            <div className="text-xs uppercase tracking-wide text-gray-500 dark:text-gray-400">Setwert (Trend)</div>
            <div className="text-2xl font-semibold text-gray-900 dark:text-gray-100 tabular-nums">
              {formatEur(setValue.total)}
            </div>
            <div className="text-xs text-gray-500 dark:text-gray-400">
              {loadedCount < cardTotal
                ? `Preise werden geladen: ${loadedCount} von ${cardTotal}`
                : `Summe aus ${setValue.priced} von ${cardTotal} Karten mit Preis`}
            </div>
          </div>
        </div>
        )}

        {cardTotal > 0 && loadedCount < cardTotal && (
          <div className="mt-2 h-1 w-full rounded bg-gray-200 dark:bg-gray-700 overflow-hidden" aria-hidden="true">
            <div
              className="h-full bg-pokemon-blue transition-all"
              style={{ width: `${Math.round((loadedCount / cardTotal) * 100)}%` }}
            />
          </div>
        )}

        {/* Eigener Bestand in diesem Set */}
        {set && !mobile && (
          <div className="mt-4 bg-white dark:bg-gray-800 rounded-lg shadow p-4 sm:p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
              <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                Dein Bestand
                {ownership.complete && (
                  <span className="ml-2 rounded-full bg-green-100 dark:bg-green-900/40 px-2 py-0.5 text-xs font-medium text-green-700 dark:text-green-300">
                    Master Set vollständig
                  </span>
                )}
              </h2>
              <p className="text-sm text-gray-600 dark:text-gray-300 tabular-nums">
                {ownership.ownedCards} von {ownership.total} Karten
                {ownership.reverseTotal > 0 && ` · Reverse Holo ${ownership.reverseOwned} von ${ownership.reverseTotal}`}
              </p>
            </div>
            <div
              className="mt-2 h-2 w-full rounded bg-gray-200 dark:bg-gray-700 overflow-hidden"
              role="progressbar"
              aria-label="Fortschritt im Set"
              aria-valuemin={0}
              aria-valuemax={ownership.total}
              aria-valuenow={ownership.ownedCards}
            >
              <div
                className="h-full bg-green-500 transition-all"
                style={{ width: `${ownership.total ? (ownership.ownedCards / ownership.total) * 100 : 0}%` }}
              />
            </div>
            {ownership.ownedCards > 0 && (
              <dl className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
                <div>
                  <dt className="text-gray-500 dark:text-gray-400">Wert deiner Karten</dt>
                  <dd className="text-lg font-semibold text-gray-900 dark:text-gray-100 tabular-nums">
                    {formatEur(ownership.entryValue + ownership.catalogValue)}
                  </dd>
                </div>
                <div>
                  <dt className="text-gray-500 dark:text-gray-400">davon Sammlungseinträge</dt>
                  <dd className="font-medium text-gray-900 dark:text-gray-100 tabular-nums">
                    {formatEur(ownership.entryValue)}
                  </dd>
                </div>
                <div>
                  <dt className="text-gray-500 dark:text-gray-400">davon Katalogwert (nur abgehakt)</dt>
                  <dd className="font-medium text-gray-900 dark:text-gray-100 tabular-nums">
                    {formatEur(ownership.catalogValue)}
                  </dd>
                </div>
              </dl>
            )}
            <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
              {ownership.ownedCards === 0
                ? 'Hake Karten ab, die du besitzt, oder übernimm sie als Eintrag in deine Sammlung.'
                : 'Der Katalogwert nutzt den Cardmarket-Trend und zählt nicht zum Sammlungswert.'}
              {ownership.unpriced > 0 && ` ${ownership.unpriced} abgehakte Karten haben keinen Katalogpreis.`}
            </p>
          </div>
        )}

        {filters}
        {mobile && (
          <ScrollTools
            filters={filters}
            filtered={query !== '' || ownedFilter !== 'all'}
            filterKey={`${query}|${ownedFilter}|${sort}`}
            result={`${visibleCards.length} ${visibleCards.length === 1 ? 'Karte' : 'Karten'}`}
          />
        )}

        {/* Kartenraster */}
        <div className={`mt-4 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 ${mobile ? 'gap-2' : 'gap-4'}`}>
          {!set &&
            Array.from({ length: 12 }).map((_, i) => (
              <div key={i} className="aspect-[5/7] rounded-lg bg-gray-200 dark:bg-gray-800 animate-pulse" />
            ))}
          {visibleCards.map((card) => {
            const detail = details[card.id];
            const price = detail ? summarizePricing(detail) : null;
            const own = ownershipOf(card.id);
            const has = own.variants.length > 0;
            const viaEntry = own.entryVariants.length > 0;
            const wished = wishedVariants(wishlist, card.id, lang);
            const Heart = wished.length > 0 ? HeartSolidIcon : HeartIcon;
            return (
              <div
                key={card.id}
                className={`relative rounded-lg bg-white dark:bg-gray-800 shadow overflow-hidden transition hover:ring-2 hover:ring-pokemon-blue ${
                  has ? 'ring-2 ring-green-500' : ''
                }`}
              >
                <button
                  type="button"
                  onClick={() => toggleCatalogOwned(setKey, card.id, 'normal')}
                  disabled={own.entryVariants.includes('normal')}
                  aria-pressed={has}
                  aria-label={has ? `${card.name}: vorhanden` : `${card.name} als vorhanden markieren`}
                  title={
                    viaEntry
                      ? 'In deiner Sammlung eingetragen'
                      : has
                        ? 'Vorhanden – Klick entfernt die Markierung'
                        : 'Als vorhanden markieren'
                  }
                  className={`absolute top-1 left-1 z-10 flex ${mobile ? 'h-9 w-9' : 'h-7 w-7'} items-center justify-center rounded-full border-2 shadow focus:outline-none focus:ring-2 focus:ring-pokemon-blue ${
                    has
                      ? 'border-green-500 bg-green-500 text-white'
                      : 'border-white/80 bg-black/40 text-transparent hover:text-white'
                  } ${viaEntry ? 'cursor-default' : ''}`}
                >
                  <CheckIcon className="h-4 w-4" strokeWidth={3} />
                </button>
                {/* Neben dem Haken, weil rechts oben das „EN“-Schild der Ersatzbilder sitzt. */}
                <button
                  type="button"
                  onClick={() => toggleWish(card, wished)}
                  aria-pressed={wished.length > 0}
                  aria-label={wished.length > 0 ? `${card.name} von der Wunschliste nehmen` : `${card.name} auf die Wunschliste`}
                  title={wished.length > 0 ? 'Auf der Wunschliste – Klick entfernt sie' : 'Auf die Wunschliste'}
                  className={`absolute top-1 ${mobile ? 'left-12 h-9 w-9' : 'left-10 h-7 w-7'} z-10 flex items-center justify-center rounded-full border-2 shadow focus:outline-none focus:ring-2 focus:ring-pokemon-blue ${
                    wished.length > 0
                      ? 'border-pink-500 bg-pink-500 text-white'
                      : 'border-white/80 bg-black/40 text-white/80 hover:text-white'
                  }`}
                >
                  <Heart className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setSelected(card)}
                  className="block w-full text-left focus:outline-none focus:ring-2 focus:ring-inset focus:ring-pokemon-blue"
                >
                <div className="relative aspect-[5/7] bg-gray-100 dark:bg-gray-900 flex items-center justify-center">
                  <FallbackImage
                    sources={catalogCardImageSources(lang, card, setId, 'low', englishImages[card.localId])}
                    alt={card.name}
                    loading="lazy"
                    showLanguageBadge={lang !== 'en'}
                    className="h-full w-full object-contain"
                    fallback={<span className="text-xs text-gray-400 p-2 text-center">Kein Bild</span>}
                  />
                </div>
                <div className="p-2">
                  <div className="text-xs text-gray-500 dark:text-gray-400 tabular-nums">
                    {card.localId}
                    {set && set.cardCount.official > 0 && /^\d+$/.test(card.localId) && `/${String(set.cardCount.official).padStart(card.localId.length, '0')}`}
                  </div>
                  <div className="text-sm font-medium text-gray-900 dark:text-gray-100 truncate">{card.name}</div>
                  <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-2">
                    <span className="text-sm font-semibold text-gray-900 dark:text-gray-100 tabular-nums">
                      {detail ? formatEur(price?.trend) : <span className="inline-block h-4 w-12 rounded bg-gray-200 dark:bg-gray-700 animate-pulse align-middle" />}
                    </span>
                    {lang !== 'ja' && price?.reverseTrend !== null && price?.reverseTrend !== undefined && (
                      <span className="text-xs text-gray-500 dark:text-gray-400 tabular-nums" title="Reverse Holo">
                        RH {formatEur(price.reverseTrend)}
                      </span>
                    )}
                  </div>
                </div>
                </button>
              </div>
            );
          })}
        </div>

        {set && visibleCards.length === 0 && (
          <p className="mt-6 text-sm text-gray-500 dark:text-gray-400">
            {cardTotal === 0 ? 'Für dieses Set hat TCGdex noch keine Kartenliste.' : 'Keine Karte gefunden.'}
          </p>
        )}
      </div>

      {selected && (
        <CatalogCardDialog
          card={selected}
          detail={selectedDetail}
          englishImage={englishImages[selected.localId]}
          setId={setId}
          setName={set?.name}
          lang={lang}
          initialVariant={presetVariant}
          onClose={closeSelected}
        />
      )}
    </div>
  );
};

// iPhone: weniger Rand, größere Tippflächen.
const mobile = isMobileApp();

const BackLink: React.FC = () => (
  <Link
    to="/katalog"
    className="inline-flex items-center text-sm text-pokemon-blue dark:text-blue-300 hover:underline"
  >
    <ArrowLeftIcon className="h-4 w-4 mr-1" /> Alle Sets
  </Link>
);

export default CardCatalogSetRoute;
