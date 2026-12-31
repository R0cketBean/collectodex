import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AdjustmentsHorizontalIcon, ArrowPathIcon, CameraIcon, ChevronDownIcon, PhotoIcon, VideoCameraIcon } from '@heroicons/react/24/outline';
import CatalogCardDialog from '../components/catalog/CatalogCardDialog';
import LastAdded from '../components/scanner/LastAdded';
import LiveCamera, { type CameraShot } from '../components/scanner/LiveCamera';
import ScanResults from '../components/scanner/ScanResults';
import ScanStrip from '../components/scanner/ScanStrip';
import ScanStack from '../components/scanner/ScanStack';
import SortStack, { ScanNotice, SortVerdictBanner } from '../components/scanner/SortStack';
import { useMetaUsage } from '../hooks/useMetaUsage';
import StackOffers from '../components/sync/StackOffers';
import { SORT_STACK_KEY, useScanStack } from '../hooks/useScanStack';
import { firstLoadableImage } from '../utils/imageProbe';
import type { CardCondition } from '../utils/cardCondition';
import { countCard, countNote, stackKey, stackTotals, type CountKind, type NewStackEntry, type StackEntry } from '../utils/scanStack';
import { DEFAULT_SORT_THRESHOLD, sortTotals } from '../utils/sortStack';
import { useFeedback } from '../context/FeedbackContext';
import { useCatalogSettings } from '../hooks/useCatalogSettings';
import { findScanCandidates, tcgdexSource } from '../services/cardScan';
import { createVisualMatcher } from '../services/imageMatch';
import { CATALOG_LANGUAGES, cardmarketProductUrl, catalogCardImageSources, formatEur, isCatalogLang } from '../services/tcgdex';
import type { OcrResult } from '../types/electron';
import type { CatalogLang, CatalogVariant } from '../types/models';
import { isConfident, parseScan, type RankedCandidate, type ScanInfo } from '../utils/cardScan';
import { buildCardmarketFilter } from '../utils/catalogSettings';
import PageHeader from '../mobile/PageHeader';
import { useItemEditor } from '../mobile/useItemEditor';
import { isMac, isMobileApp, isWindows } from '../utils/platform';
import { toReadablePhoto } from '../utils/scanPhoto';
import { PURPOSE_KEY } from '../utils/scanPurpose';
import { openExternal } from '../utils/openExternal';
import { shrinkDataUrl } from '../utils/imageStorage';
import { inputClass, labelClass, primaryButtonClass, secondaryButtonSmallClass } from '../utils/formStyles';

// Kartenscanner (#168): Foto einer Karte ablegen, die Texterkennung (Mac:
// Apple Vision, Windows: PaddleOCR) liest Set-Code, Nummer und Namen, der Katalog liefert
// passende Karten. Ein Klick öffnet die Karte im Scanner selbst; hinzugefügt
// wird dort wie im Katalog, mit Variante und Kategorie.
// Live-Kamera (#169): statt eines Fotos das Kamerabild, z. B. vom iPhone.
// Sprache der Karte wählbar; „DE“/„EN“ neben dem Set-Code stellt sie selbst um.
// Stapel-Modus (#171): sichere Treffer landen in einer Liste mit Gesamtwert.
// Bildvergleich (#170): Reicht der Text nicht, entscheidet das Artwork mit.
// Sichten: Doppelte oder Bulk scannen und an einer Preisgrenze in „lohnt sich“
// und „Bulk“ trennen – eigener Stapel, die Sammlung bleibt unverändert.

type Mode = 'photo' | 'camera';
const MODE_KEY = 'collectodex_scanner_mode';
const readMode = (): Mode => {
  try {
    const stored = localStorage.getItem(MODE_KEY);
    if (stored === 'camera' || stored === 'photo') return stored;
  } catch {
    // Dann gilt die Vorgabe.
  }
  return isMobileApp() ? 'camera' : 'photo';
};

const LANG_KEY = 'collectodex_scanner_lang';
type Purpose = 'collect' | 'sort';
const readPurpose = (): Purpose => {
  try {
    return localStorage.getItem(PURPOSE_KEY) === 'sort' ? 'sort' : 'collect';
  } catch {
    return 'collect';
  }
};
const THRESHOLD_KEY = 'collectodex_scanner_sort_threshold';
const readThreshold = (): number => {
  try {
    const value = Number(localStorage.getItem(THRESHOLD_KEY));
    return localStorage.getItem(THRESHOLD_KEY) !== null && Number.isFinite(value) && value >= 0 ? value : DEFAULT_SORT_THRESHOLD;
  } catch {
    return DEFAULT_SORT_THRESHOLD;
  }
};
const STACK_MODE_KEY = 'collectodex_scanner_stack_mode';
const readFlag = (key: string) => {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
};

/** Karte, die in der Detailansicht geöffnet ist (aus den Treffern oder dem Stapel). */
interface OpenCard {
  cardId: string;
  setId: string;
  setName: string;
  localId: string;
  name: string;
  image?: string;
  /** Eigenes Scan-Foto als Ersatz für ein fehlendes Katalogbild. */
  photo?: string;
  lang: CatalogLang;
  variant: CatalogVariant;
  condition?: CardCondition;
}
const readLang = (): CatalogLang => {
  try {
    const value = localStorage.getItem(LANG_KEY);
    return isCatalogLang(value) ? value : 'de';
  } catch {
    return 'de';
  }
};
/** Sprachkürzel neben dem Set-Code („SVI DE“) → Katalogsprache. */
const LANG_FROM_CODE: Record<string, CatalogLang> = { DE: 'de', EN: 'en' };

type Phase = 'idle' | 'reading' | 'searching' | 'done' | 'error';
// Ab hier gilt das Lesen als langsam (sonst unter einer Sekunde).
const SLOW_READ_MS = 4000;
// Längste Kante des Scan-Fotos im Stapel: groß genug für die Kartenansicht, aber
// begrenzt (bis rund 32 KB je Karte), weil der Stapel in localStorage liegt.
const STACK_PHOTO_EDGE = 480;

const ACCEPT = 'image/jpeg,image/png,image/heic,image/heif,image/webp,image/tiff,.heic,.heif';

// Windows öffnet kein HEIC und kein TIFF.
const ACCEPT_WINDOWS = 'image/jpeg,image/png,image/webp';

const readAsDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Datei nicht lesbar'));
    reader.readAsDataURL(file);
  });

// HEIC-Dateien meldet macOS teils ohne Typ; dann hilft die Endung.
const withImageType = (dataUrl: string, fileName: string) =>
  dataUrl.startsWith('data:application/octet-stream') || dataUrl.startsWith('data:;')
    ? dataUrl.replace(/^data:[^;]*;/, `data:image/${/\.heif$/i.test(fileName) ? 'heif' : 'heic'};`)
    : dataUrl;

const describeInfo = (info: ScanInfo) =>
  [
    [info.setCode, info.lang].filter(Boolean).join(' '),
    info.number ? `${info.number}${info.total ? `/${info.total}` : ''}` : '',
    info.name ?? '',
  ].filter(Boolean);

const Scanner: React.FC = () => {
  const { notify } = useFeedback();
  const fileInput = useRef<HTMLInputElement>(null);
  const [available, setAvailable] = useState<boolean | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [ocr, setOcr] = useState<OcrResult | null>(null);
  const [info, setInfo] = useState<ScanInfo>({});
  const [draft, setDraft] = useState<ScanInfo>({});
  const [results, setResults] = useState<RankedCandidate[]>([]);
  const [dragging, setDragging] = useState(false);
  const [mode, setModeState] = useState<Mode>(readMode);
  // Live-Kamera: Hinweis, wenn eine Aufnahme nichts Lesbares enthielt.
  const [hint, setHint] = useState<string | null>(null);
  const settledPhase = useRef<Phase>('idle');
  // Entzerrte Karte des letzten Scans für den Bildvergleich (nur wenn der Kartenrand gefunden wurde).
  const scanImage = useRef<string | null>(null);
  // Dasselbe als Ersatzbild für den Stapel – auch wenn der Kartenrand fehlte.
  const scanPhoto = useRef<string | null>(null);
  // Reverse Holo ist auf dem Foto nicht vom normalen Druck zu unterscheiden
  // (gleicher Text) – deshalb von Hand; bleibt für einen ganzen Stapel an.
  const [reverse, setReverse] = useState(false);
  const [lang, setLangState] = useState<CatalogLang>(readLang);
  const langRef = useRef(lang);
  const [selected, setSelected] = useState<OpenCard | null>(null);
  // Zuletzt übernommener Eintrag: lässt sich hier gleich bearbeiten.
  const [lastAddedId, setLastAddedId] = useState<string | null>(null);
  const { editor, edit, editById } = useItemEditor();
  const reverseRef = useRef(reverse);
  reverseRef.current = reverse;
  const [stackMode, setStackModeState] = useState(() => readFlag(STACK_MODE_KEY));
  const stackModeRef = useRef(stackMode);
  stackModeRef.current = stackMode;
  const stackApi = useScanStack();
  const { stack } = stackApi;
  // Sichten: eigener Stapel, eigene Grenze; zuletzt gesichtete Karte für die große Anzeige.
  const sortApi = useScanStack(SORT_STACK_KEY);
  const sortStack = sortApi.stack;
  const catalogSettings = useCatalogSettings();
  const [purpose, setPurposeState] = useState<Purpose>(readPurpose);
  const metaUsage = useMetaUsage(sortStack, purpose === 'sort');
  const purposeRef = useRef(purpose);
  purposeRef.current = purpose;
  const [threshold, setThresholdState] = useState(readThreshold);
  const [lastSortKey, setLastSortKey] = useState<string | null>(null);
  // Kamera: Die neue Karte war nicht lesbar – das angezeigte Ergebnis gehört noch zur vorigen.
  const [unreadable, setUnreadable] = useState(false);
  // Zuletzt gezählte Karte: Verrutscht sie nur, zählt die Automatik sie nicht noch einmal.
  // `key` ist die Zeile, in der sie jetzt liegt (Zustand oder Fassung können sich geändert haben).
  const lastCounted = useRef<{ card: string; key: string } | null>(null);
  // Was mit der letzten Karte geschah: neu, Anzahl erhöht oder nicht noch einmal gezählt.
  const [count, setCount] = useState<{ key: string; name: string; kind: CountKind; quantity: number } | null>(null);
  const addCollect = stackApi.add;
  const addSort = sortApi.add;
  const setCollectPhoto = stackApi.setPhoto;
  const setSortPhoto = sortApi.setPhoto;
  const addEntry = useCallback(
    (entry: NewStackEntry) => {
      const key = stackKey(entry);
      const before = countCard(activeStackRef.current, entry);
      const kind = before > 0 ? 'more' : 'new';
      setCount({ key, name: entry.name, kind, quantity: before + 1 });
      lastCounted.current = { card: `${purposeRef.current}|${key}`, key };
      setHint(
        `„${entry.name}“: ${countNote(kind, before + 1) ?? `liegt im ${purposeRef.current === 'sort' ? 'Sichten-Stapel' : 'Stapel'}`}.`
      );
      if (purposeRef.current === 'sort') {
        addSort(entry);
        setLastSortKey(key);
      } else {
        addCollect(entry);
      }
    },
    [addCollect, addSort]
  );
  const activeStack = purpose === 'sort' ? sortStack : stack;
  const activeStackRef = useRef(activeStack);
  activeStackRef.current = activeStack;
  const lastSorted = lastSortKey ? sortStack.find((e) => e.key === lastSortKey) : undefined;
  const countedNote = count && activeStack.some((e) => e.key === count.key) ? countNote(count.kind, count.quantity) : null;

  const setPurpose = (next: Purpose) => {
    setPurposeState(next);
    setUnreadable(false);
    setCount(null);
    setHint(null);
    try {
      localStorage.setItem(PURPOSE_KEY, next);
    } catch {
      // Nur eine Bequemlichkeit.
    }
  };
  const setThreshold = (next: number) => {
    setThresholdState(next);
    try {
      localStorage.setItem(THRESHOLD_KEY, String(next));
    } catch {
      // Nur eine Bequemlichkeit.
    }
  };

  const setStackMode = (on: boolean) => {
    setStackModeState(on);
    try {
      localStorage.setItem(STACK_MODE_KEY, on ? '1' : '0');
    } catch {
      // Nur eine Bequemlichkeit.
    }
  };

  // Sichten: Cardmarket-Seite der Karte, immer nach ihrer Sprache gefiltert.
  const checkPrice = (e: StackEntry) =>
    openExternal(cardmarketProductUrl(e.price?.idProduct, e.name, buildCardmarketFilter(catalogSettings, e.lang, true, e.variant, e.condition)));

  // Zeile wechselt durch Zustand oder Fassung den Schlüssel: große Anzeige und
  // Doppelzählungsschutz folgen der Karte.
  const follow = (from: string, to: string) => {
    setLastSortKey((k) => (k === from ? to : k));
    setCount((c) => (c?.key === from ? { ...c, key: to } : c));
    if (lastCounted.current?.key === from) lastCounted.current = { ...lastCounted.current, key: to };
  };
  const changeRow = (key: string, patch: Partial<Pick<StackEntry, 'variant' | 'condition'>>, apply: () => void) => {
    const entry = activeStack.find((e) => e.key === key);
    if (!entry) return;
    apply();
    follow(key, stackKey({ ...entry, ...patch }));
  };
  const changeCondition = (key: string, condition: CardCondition | undefined, single = false) =>
    changeRow(key, { condition }, () => sortApi.setCondition(key, condition, single));

  const variantNow = (): CatalogVariant => (reverseRef.current ? 'reverse' : 'normal');
  const countInStack = (c: RankedCandidate) =>
    countCard(activeStack, { cardId: c.cardId, lang, variant: variantNow() });
  const bestCount = results[0] ? countInStack(results[0]) : 0;
  const addToStack = useCallback(
    (c: RankedCandidate) => {
      const lang = langRef.current;
      addEntry({
        cardId: c.cardId,
        setId: c.setId,
        setName: c.setName,
        localId: c.localId,
        name: c.name,
        image: c.image,
        lang,
        variant: reverseRef.current ? 'reverse' : 'normal',
      });
      // Kein Katalogbild (vor allem japanische Karten): das eigene Foto zeigen.
      const photo = scanPhoto.current;
      if (!photo) return;
      const setPhoto = purposeRef.current === 'sort' ? setSortPhoto : setCollectPhoto;
      // Erst das Laden zeigt, ob es ein Katalogbild gibt.
      void firstLoadableImage(catalogCardImageSources(lang, c, c.setId))
        .then((found) => (found ? undefined : shrinkDataUrl(photo, STACK_PHOTO_EDGE)))
        .then(
          (small) => small && setPhoto(c.cardId, lang, small),
          () => undefined
        );
    },
    [addEntry, setCollectPhoto, setSortPhoto]
  );

  const setLang = (next: CatalogLang) => {
    langRef.current = next;
    setLangState(next);
    try {
      localStorage.setItem(LANG_KEY, next);
    } catch {
      // Nur eine Bequemlichkeit.
    }
  };

  const setMode = (next: Mode) => {
    setModeState(next);
    setUnreadable(false);
    setHint(null);
    try {
      localStorage.setItem(MODE_KEY, next);
    } catch {
      // Nur eine Bequemlichkeit.
    }
  };

  useEffect(() => {
    const check = window.electronAPI?.isScannerAvailable;
    if (!check) {
      setAvailable(false);
      return;
    }
    check()
      .then((ok) => {
        setAvailable(ok);
        // Texterkennung schon vorbereiten: macOS lädt das Modell beim ersten Mal lange.
        if (ok) window.electronAPI?.warmUpScanner?.().catch(() => {});
      })
      .catch(() => setAvailable(false));
  }, []);

  // Dauert das Lesen länger, liegt es fast immer am ersten Laden des Modells.
  // Nur in der iPhone-Vorabversion angezeigt: Tempo der Texterkennung auf dem Gerät.
  const [readMs, setReadMs] = useState<number | null>(null);
  const [slowRead, setSlowRead] = useState(false);
  useEffect(() => {
    setSlowRead(false);
    if (phase !== 'reading') return;
    const timer = window.setTimeout(() => setSlowRead(true), SLOW_READ_MS);
    return () => window.clearTimeout(timer);
  }, [phase]);
  const busyText =
    phase === 'reading'
      ? slowRead
        ? 'Texterkennung wird vorbereitet – beim ersten Scan bis zu einer Minute …'
        : 'Karte wird gelesen …'
      : 'Katalog wird durchsucht …';

  /** `fromScan`: frisch gescannt – im Stapel-Modus kommt ein sicherer Treffer gleich in den Stapel. */
  const search = useCallback(async (next: ScanInfo, fromScan = false, auto = false) => {
    setUnreadable(false);
    setCount(null);
    setInfo(next);
    setDraft(next);
    setPhase('searching');
    try {
      const visual = scanImage.current ? createVisualMatcher(scanImage.current, langRef.current) : undefined;
      const found = await findScanCandidates(next, tcgdexSource(langRef.current), visual);
      setInfo(found.info);
      setDraft(found.info);
      setResults(found.candidates);
      // Im Sichten-Modus landet jeder sichere Treffer im Sichten-Stapel.
      if (fromScan && (purposeRef.current === 'sort' || stackModeRef.current) && isConfident(found.candidates)) {
        const card = found.candidates[0];
        const key = stackKey({ cardId: card.cardId, lang: langRef.current, variant: variantNow() });
        const counted = `${purposeRef.current}|${key}`;
        const last = lastCounted.current?.card === counted ? lastCounted.current : null;
        const present = last && activeStackRef.current.find((e) => e.key === last.key);
        if (auto && present) {
          if (purposeRef.current === 'sort') setLastSortKey(present.key);
          setCount({ key: present.key, name: card.name, kind: 'repeat', quantity: present.quantity });
          setHint(`„${card.name}“: ${countNote('repeat', present.quantity)}`);
        } else {
          addToStack(card);
        }
      } else if (fromScan) {
        // Unsicher und nicht gezählt: Die große Anzeige darf nicht die vorige Karte zeigen.
        lastCounted.current = null;
        setLastSortKey(null);
      }
      setPhase('done');
      return isConfident(found.candidates);
    } catch {
      setResults([]);
      setError('Der Kartenkatalog ist gerade nicht erreichbar.');
      setPhase('error');
    }
  }, [addToStack]);

  const scanDataUrl = useCallback(
    async (dataUrl: string, shot?: CameraShot) => {
      const fromCamera = Boolean(shot);
      const recognize = window.electronAPI?.recognizeCard;
      if (!recognize) return;
      setError(null);
      setHint(null);
      if (!fromCamera) {
        setResults([]);
        setOcr(null);
        setPreview(null);
        scanImage.current = null;
        scanPhoto.current = null;
      }
      setPhase((p) => {
        if (p !== 'reading' && p !== 'searching') settledPhase.current = p;
        return 'reading';
      });
      try {
        const started = performance.now();
        const result = await recognize(dataUrl, langRef.current);
        setReadMs(performance.now() - started);
        const parsed = parseScan(result.lines);
        // Karte liegt quer oder kopfüber: Kamerabild für die nächsten Karten aufrichten.
        if (result.turn && parsed.number) shot?.turned(result.turn);
        const pictured = result.cardDetected && Boolean(result.preview);
        // Ohne Nummer und Namen hilft noch die Set-Größe – zusammen mit dem Bild.
        const readable = Boolean(parsed.number || parsed.name || (pictured && parsed.total));
        const codeLang = parsed.lang ? LANG_FROM_CODE[parsed.lang] : undefined;
        if (codeLang && codeLang !== langRef.current) setLang(codeLang);
        // Kamera: Aufnahme ohne lesbare Karte (Hand im Bild, leerer Tisch)
        // still übergehen und das letzte Ergebnis stehen lassen.
        if (fromCamera && !readable) {
          setUnreadable(true);
          shot?.unreadable();
          setPhase(settledPhase.current);
          return;
        }
        setUnreadable(false);
        setOcr(result);
        setPreview(result.preview ?? (dataUrl.startsWith('data:image/heic') ? null : dataUrl));
        scanImage.current = pictured ? (result.preview ?? null) : null;
        scanPhoto.current = result.preview ?? null;
        if (!readable) {
          setInfo(parsed);
          setDraft(parsed);
          setError('Auf dem Foto war keine Kartennummer und kein Name lesbar. Trage sie unten selbst ein oder nimm ein schärferes Foto auf.');
          setPhase('error');
          return;
        }
        const sure = await search(parsed, true, shot?.auto);
        // Nur ein Name ohne Nummer: meist noch unscharf, also noch einmal versuchen.
        if (sure === false && !parsed.number) shot?.unreadable();
      } catch (e) {
        setError(e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(e));
        setPhase('error');
      }
    },
    [search]
  );

  const scanFile = useCallback(
    async (file: File) => {
      try {
        const photo = withImageType(await readAsDataUrl(file), file.name);
        await scanDataUrl(isWindows() ? await toReadablePhoto(photo) : photo);
      } catch (e) {
        // Den Treffer der vorigen Karte nicht neben der Fehlermeldung stehen lassen.
        setResults([]);
        setPreview(null);
        setError(e instanceof Error ? e.message : String(e));
        setPhase('error');
      }
    },
    [scanDataUrl]
  );
  const scanCapture = useCallback(
    (dataUrl: string, shot: CameraShot) => void scanDataUrl(dataUrl, shot),
    [scanDataUrl]
  );

  const onFiles = (files: FileList | null) => {
    const file = files?.[0];
    if (file) void scanFile(file);
  };

  const busy = phase === 'reading' || phase === 'searching';
  // Ist einmal ein Ergebnis da, bleibt der Bereich beim nächsten Lesen stehen (nur
  // blasser). Sonst wird die Seite kurz und springt beim Scrollen hin und her.
  const settled = phase === 'done' || phase === 'error';
  const hadResult = useRef(false);
  if (settled) hadResult.current = true;
  const showResult = settled || (busy && hadResult.current);
  const confident = isConfident(results);
  const mobile = isMobileApp();
  const [showOptions, setShowOptions] = useState(false);
  const details = useRef<HTMLDivElement>(null);
  const closeSelected = useCallback(() => setSelected(null), []);

  const changeLang = (next: CatalogLang) => {
    setLang(next);
    // Schon gelesene Angaben gleich im anderen Katalog suchen.
    if ((phase === 'done' || phase === 'error') && (draft.number || draft.name)) {
      setError(null);
      void search(draft);
    }
  };

  const kindSwitch = (
          <div role="tablist" aria-label="Art der Aufnahme" className="inline-flex rounded-lg bg-gray-100 p-1 dark:bg-gray-800">
            {(
              [
                ['camera', 'Kamera', VideoCameraIcon],
                ['photo', 'Foto', PhotoIcon],
              ] as const
            ).map(([value, label, Icon]) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={mode === value}
                disabled={busy}
                onClick={() => setMode(value)}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                  mode === value
                    ? 'bg-white text-gray-900 shadow-sm dark:bg-gray-700 dark:text-gray-100'
                    : 'text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-200'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" /> {label}
              </button>
            ))}
          </div>
  );
  const openCandidate = (c: RankedCandidate) =>
    setSelected({
      ...c,
      lang,
      variant: variantNow(),
      // Das Foto zeigt die gescannte Karte, also nur beim besten Treffer.
      photo: c === results[0] ? (scanPhoto.current ?? undefined) : undefined,
    });
  const statusBlock = (purpose === 'sort' || unreadable || countedNote) && (
                <div className={mobile ? '' : 'mb-4 -mt-3'}>
                  {busy ? (
                    <ScanNotice tone="neutral" title="Wird gelesen …" text="Karte noch liegen lassen" />
                  ) : unreadable ? (
                    <ScanNotice
                      title="Nicht lesbar"
                      text={
                        results.length > 0
                          ? 'Gerade halten und kurz warten. Unten steht noch die vorige Karte.'
                          : 'Gerade in den Rahmen legen und kurz warten.'
                      }
                    />
                  ) : purpose === 'sort' && lastSorted ? (
                    <SortVerdictBanner entry={lastSorted} threshold={threshold} basis={catalogSettings.sortPriceBasis} note={countedNote} metaUse={metaUsage.metaOf(lastSorted)} onCondition={(key, c) => changeCondition(key, c, true)} onOwnPrice={sortApi.setOwnPrice} onCheckPrice={checkPrice} />
                  ) : purpose === 'collect' && count && countedNote ? (
                    <ScanNotice tone="neutral" title={count.name} text={countedNote} />
                  ) : (
                    phase === 'done' && (
                      <ScanNotice
                        title={results.length > 0 ? 'Bitte prüfen' : 'Nicht gefunden'}
                        text={
                          results.length > 0
                            ? bestCount > 0
                              ? `Noch nicht gezählt, liegt aber schon ${bestCount}× im Stapel. Weiteres Exemplar? Unten auf „${bestCount}× im Stapel“ klicken.`
                              : 'Noch nicht gezählt. Wähle unten die richtige Karte.'
                            : 'Korrigiere unten die Angaben oder scanne noch einmal.'
                        }
                      />
                    )
                  )}
                </div>
              );
  const lastAdded = purpose === 'collect' && <LastAdded itemId={lastAddedId} onEdit={edit} />;
  // iPhone: Ergebnis direkt unter Kamera oder Foto; beim Sichten die große Anzeige.
  const mobileResult = mobile && (
    <div className={`mt-3 ${purpose === 'sort' ? 'min-h-[11rem]' : ''}`} aria-live="polite">
      {purpose === 'sort' && !error && (settled || busy) ? (
        statusBlock
      ) : (
        <ScanStrip
          best={results[0]}
          confident={confident}
          lang={lang}
          reverse={reverse}
          busyText={busy ? busyText : null}
          locked={phase === 'searching'}
          unreadable={unreadable}
          searched={settled}
          error={error}
          idleText={mode === 'camera' ? 'Halte eine Karte in den Rahmen' : 'Wähle ein Foto einer Karte aus'}
          note={countedNote}
          onOpen={openCandidate}
          onAddToStack={stackMode ? addToStack : undefined}
          stackCount={bestCount}
        />
      )}
      {lastAdded}
      {showResult && (
        <button
          type="button"
          onClick={() => details.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
          className="mt-1 flex w-full items-center justify-center gap-1 py-2 text-sm font-medium text-pokemon-blue dark:text-blue-300"
        >
          {purpose === 'sort' && results.length > 0
            ? 'Treffer und Angaben'
            : results.length > 1
              ? `${results.length - 1} weitere Treffer und Angaben`
              : 'Angaben korrigieren'}
          <ChevronDownIcon className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );

  return (
    <div className={mobile ? '' : 'py-6'}>
      <div className="max-w-6xl mx-auto px-4 sm:px-6 md:px-8">
        {mobile ? <PageHeader title="Scanner" /> : <h1 className="text-2xl font-semibold text-gray-900 dark:text-gray-100">Kartenscanner</h1>}
        {/* Auf dem iPhone zählt der Platz für Kamerabild und Ergebnis. */}
        {!isMobileApp() && (
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Scanne eine Karte mit der Kamera{isMac() ? ' – am besten mit dem iPhone –' : ''} oder lege ein Foto ab. Gelesen werden
            Kartennummer, Set und Name; die Bilder bleiben auf deinem Rechner.
          </p>
        )}

        {available === false && (
          <div className="mt-6 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-900/30 dark:text-amber-200">
            Der Kartenscanner steht nur in der App für Mac und Windows zur Verfügung.
          </div>
        )}

        {available && (
          <div className={`flex flex-wrap items-center gap-y-3 ${mobile ? 'gap-x-2' : 'mt-4 gap-x-6'}`}>
          <div role="tablist" aria-label="Zweck des Scans" className="inline-flex rounded-lg bg-gray-100 p-1 dark:bg-gray-800">
            {(
              [
                ['collect', 'Sammeln', 'Karten für die Sammlung erfassen'],
                ['sort', 'Sichten', 'Doppelte oder Bulk nach Wert sortieren – ändert die Sammlung nicht'],
              ] as const
            ).map(([value, label, title]) => (
              <button
                key={value}
                type="button"
                role="tab"
                title={title}
                aria-selected={purpose === value}
                onClick={() => setPurpose(value)}
                className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                  purpose === value
                    ? 'bg-white text-gray-900 shadow-sm dark:bg-gray-700 dark:text-gray-100'
                    : 'text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
            {!mobile && kindSwitch}
            <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
              <span className={mobile ? 'sr-only' : 'whitespace-nowrap'}>Sprache der Karte</span>
              <select
                value={lang}
                disabled={busy}
                onChange={(e) => isCatalogLang(e.target.value) && changeLang(e.target.value)}
                className={`${inputClass} w-auto py-1.5`}
              >
                {CATALOG_LANGUAGES.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.label}
                  </option>
                ))}
              </select>
            </label>
            {mobile && (
              <button
                type="button"
                onClick={() => setShowOptions((v) => !v)}
                aria-expanded={showOptions}
                aria-label="Scanner-Einstellungen"
                className={`ml-auto rounded-lg p-2.5 ${showOptions ? 'bg-pokemon-blue text-white' : 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-200'}`}
              >
                <AdjustmentsHorizontalIcon className="h-5 w-5" aria-hidden="true" />
              </button>
            )}
            {mobile && showOptions && kindSwitch}
            {purpose === 'sort' ? (
              sortStack.length > 0 && (!mobile || showOptions) && (
                <span className="rounded-full bg-gray-200 px-2 py-0.5 text-xs font-medium tabular-nums text-gray-700 dark:bg-gray-700 dark:text-gray-200">
                  {sortTotals(sortStack, threshold, catalogSettings.sortPriceBasis).valuable.cards} lohnen sich ·{' '}
                  {formatEur(sortTotals(sortStack, threshold, catalogSettings.sortPriceBasis).valuable.value)}
                </span>
              )
            ) : (!mobile || showOptions || stackMode) && (
            <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
              <input
                type="checkbox"
                checked={stackMode}
                onChange={(e) => setStackMode(e.target.checked)}
                className="rounded"
              />
              <span className="whitespace-nowrap">Stapel-Modus</span>
              {stack.length > 0 && (
                <span className="rounded-full bg-gray-200 px-2 py-0.5 text-xs font-medium tabular-nums text-gray-700 dark:bg-gray-700 dark:text-gray-200">
                  {stackTotals(stack).cards} · {formatEur(stackTotals(stack).value)}
                </span>
              )}
            </label>
            )}
          </div>
        )}

        {available && (
          <div className={`grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,320px)_1fr] ${mobile ? 'mt-3' : 'mt-4'}`}>
            {mode === 'camera' ? (
              <div>
                <LiveCamera showControls={!mobile || showOptions} paused={busy || selected !== null || editor !== null} onCapture={scanCapture} />
                {mobileResult}
                {!mobile && lastAdded}
                {!mobile && (
                <div className="mt-3 min-h-[1.25rem] text-sm" aria-live="polite">
                  {busy ? (
                    <span className="inline-flex items-center text-gray-700 dark:text-gray-200">
                      <ArrowPathIcon className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                      {busyText}
                    </span>
                  ) : (
                    hint && <span className="text-gray-500 dark:text-gray-400">{hint}</span>
                  )}
                </div>
                )}
                {mobile && showOptions && readMs !== null && (
                  <p className="text-xs tabular-nums text-gray-500 dark:text-gray-400">
                    Gelesen in {(readMs / 1000).toLocaleString('de-DE', { maximumFractionDigits: 1 })} s
                    {ocr && (ocr.cardDetected ? ' · Kartenrand erkannt' : ' · Kartenrand nicht erkannt')}
                  </p>
                )}
                {!mobile && preview && (
                  <img
                    src={preview}
                    alt="Zuletzt gelesene Karte"
                    className="mt-2 h-32 rounded border border-gray-200 object-contain dark:border-gray-700"
                  />
                )}
              </div>
            ) : (
              <div>
                <div
                  role="button"
                  tabIndex={0}
                  aria-label="Foto einer Karte auswählen oder hier ablegen"
                  onClick={() => !busy && fileInput.current?.click()}
                  onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && !busy && fileInput.current?.click()}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragging(false);
                    if (!busy) onFiles(e.dataTransfer.files);
                  }}
                  className={`relative flex aspect-[5/7] ${mobile ? 'mx-auto w-[min(100%,34dvh)]' : 'w-full'} cursor-pointer flex-col items-center justify-center overflow-hidden rounded-xl border-2 border-dashed text-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-pokemon-blue ${
                    dragging
                      ? 'border-pokemon-blue bg-blue-50 dark:bg-blue-900/20'
                      : 'border-gray-300 bg-white hover:border-gray-400 dark:border-gray-600 dark:bg-gray-800 dark:hover:border-gray-500'
                  }`}
                >
                  {preview ? (
                    <img src={preview} alt="Gelesene Karte" className="h-full w-full object-contain" />
                  ) : (
                    <div className="p-6 text-gray-500 dark:text-gray-400">
                      <PhotoIcon className="mx-auto h-10 w-10" aria-hidden="true" />
                      <p className="mt-2 text-sm font-medium text-gray-700 dark:text-gray-200">
                        {isMobileApp() ? 'Foto auswählen' : 'Foto hier ablegen'}
                      </p>
                      {!isMobileApp() && <p className="mt-1 text-xs">oder klicken zum Auswählen (JPEG, PNG, {isWindows() ? 'WebP' : 'HEIC'})</p>}
                    </div>
                  )}
                  {busy && (
                    <div className="absolute inset-0 flex items-center justify-center bg-white/70 text-sm font-medium text-gray-700 dark:bg-gray-900/70 dark:text-gray-200">
                      <ArrowPathIcon className="mr-2 h-5 w-5 animate-spin" aria-hidden="true" />
                      {busyText}
                    </div>
                  )}
                </div>
                <input
                  ref={fileInput}
                  type="file"
                  accept={isWindows() ? ACCEPT_WINDOWS : ACCEPT}
                  className="hidden"
                  onChange={(e) => {
                    onFiles(e.target.files);
                    e.target.value = '';
                  }}
                />
                {mobileResult}
                {!mobile && lastAdded}
                {preview && !busy && (
                  <button type="button" onClick={() => fileInput.current?.click()} className={`mt-3 w-full ${secondaryButtonSmallClass}`}>
                    <CameraIcon className="h-4 w-4" aria-hidden="true" /> Nächste Karte
                  </button>
                )}
                {ocr && !ocr.cardDetected && !busy && (
                  <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
                    Der Kartenrand war nicht zu erkennen; gelesen wurde das ganze Foto. Ein ruhiger, einfarbiger Hintergrund
                    hilft.
                  </p>
                )}
              </div>
            )}

            <div className="min-w-0">
              {!mobile && statusBlock}
              {phase === 'idle' && (
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  Am zuverlässigsten klappt es bei Karten ab Karmesin &amp; Purpur, die unten links einen Set-Code tragen
                  (z. B. „SVI DE 123/198“). Bei älteren Karten helfen Nummer, Name und das Artwork, das mit den
                  Katalogbildern verglichen wird.
                </p>
              )}

              {!mobile && error && (
                <div role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-800 dark:bg-red-900/30 dark:text-red-200">
                  {error}
                </div>
              )}

              {showResult && (
                <div
                  ref={details}
                  aria-busy={busy}
                  className={`transition-opacity ${unreadable ? 'opacity-50' : busy ? 'pointer-events-none opacity-60' : ''}`}
                >
                  {describeInfo(info).length > 0 && (
                    <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
                      <span className="text-gray-500 dark:text-gray-400">Gelesen:</span>
                      {describeInfo(info).map((part) => (
                        <span key={part} className="rounded-md bg-gray-100 px-2 py-0.5 font-medium text-gray-800 dark:bg-gray-700 dark:text-gray-100">
                          {part}
                        </span>
                      ))}
                    </div>
                  )}

                  {results.length > 0 && (
                    <label className="mb-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-gray-700 dark:text-gray-300">
                      <input
                        type="checkbox"
                        checked={reverse}
                        onChange={(e) => setReverse(e.target.checked)}
                        className="rounded"
                      />
                      <span className="whitespace-nowrap font-medium">Reverse Holo</span>
                      <span className="text-xs text-gray-500 dark:text-gray-400">
                        {purpose === 'sort'
                          ? '(erkennt der Scanner nicht – gilt für die nächsten Karten)'
                          : '(erkennt der Scanner nicht – wird beim Übernehmen vorausgewählt)'}
                      </span>
                    </label>
                  )}

                  {phase === 'done' && results.length === 0 && (
                    <p className="mb-4 text-sm text-gray-600 dark:text-gray-300">
                      Keine passende Karte gefunden. Prüfe die gelesenen Angaben unten und suche erneut.
                    </p>
                  )}

                  {results.length > 0 && (
                    <ScanResults
                      results={results}
                      confident={confident}
                      lang={lang}
                      reverse={reverse}
                      viewOnly={purpose === 'sort'}
                      sortBasis={purpose === 'sort' ? catalogSettings.sortPriceBasis : undefined}
                      hideBest={mobile && purpose === 'collect'}
                      onOpen={openCandidate}
                      onAddToStack={stackMode || purpose === 'sort' ? addToStack : undefined}
                      inStack={countInStack}
                    />
                  )}

                  <form
                    className="mt-6 rounded-lg border border-gray-200 p-4 dark:border-gray-700"
                    onSubmit={(e) => {
                      e.preventDefault();
                      setError(null);
                      void search(draft);
                    }}
                  >
                    <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-100">Angaben korrigieren</h2>
                    <div className="mt-3 grid gap-3 sm:grid-cols-4">
                      <label className="block">
                        <span className={labelClass}>Set-Code</span>
                        <input
                          className={`mt-1 ${inputClass}`}
                          value={draft.setCode ?? ''}
                          placeholder="z. B. SVI"
                          onChange={(e) => setDraft((d) => ({ ...d, setCode: e.target.value.trim().toUpperCase() || undefined }))}
                        />
                      </label>
                      <label className="block">
                        <span className={labelClass}>Nummer</span>
                        <input
                          className={`mt-1 ${inputClass}`}
                          value={draft.number ?? ''}
                          placeholder="z. B. 123"
                          onChange={(e) => setDraft((d) => ({ ...d, number: e.target.value.trim() || undefined }))}
                        />
                      </label>
                      <label className="block">
                        <span className={labelClass}>Set-Größe</span>
                        <input
                          className={`mt-1 ${inputClass}`}
                          inputMode="numeric"
                          value={draft.total ?? ''}
                          placeholder="z. B. 198"
                          onChange={(e) => {
                            const n = Number.parseInt(e.target.value, 10);
                            setDraft((d) => ({ ...d, total: Number.isFinite(n) ? n : undefined }));
                          }}
                        />
                      </label>
                      <label className="block">
                        <span className={labelClass}>Name</span>
                        <input
                          className={`mt-1 ${inputClass}`}
                          value={draft.name ?? ''}
                          onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value || undefined }))}
                        />
                      </label>
                    </div>
                    <button type="submit" className={`mt-3 ${primaryButtonClass}`} disabled={busy}>
                      Erneut suchen
                    </button>
                  </form>
                </div>
              )}
            </div>
          </div>
        )}

        {available && purpose === 'sort' && (
          <div className="mt-8">
            <StackOffers only="sortStack" />
            <SortStack
              stack={sortStack}
              threshold={threshold}
              basis={catalogSettings.sortPriceBasis}
              usage={metaUsage}
              onThreshold={setThreshold}
              onQuantity={sortApi.setQuantity}
              onVariant={(key, variant) => changeRow(key, { variant }, () => sortApi.setVariant(key, variant))}
              onCondition={(key, c) => changeCondition(key, c)}
              onOwnPrice={sortApi.setOwnPrice}
              onRemove={sortApi.remove}
              onImport={sortApi.importEntries}
              onRestore={sortApi.restore}
              onClear={sortApi.clear}
              onOpen={(e: StackEntry) => setSelected(e)}
            />
          </div>
        )}

        {available && purpose === 'collect' && stackMode && (
          <div className="mt-8">
            <StackOffers only="scanStack" />
            <ScanStack
              stack={stack}
              onQuantity={stackApi.setQuantity}
              onVariant={(key, variant) => changeRow(key, { variant }, () => stackApi.setVariant(key, variant))}
              onRemove={stackApi.remove}
              onRemoveMany={stackApi.removeMany}
              onClear={stackApi.clear}
              onOpen={(e: StackEntry) => setSelected(e)}
            />
          </div>
        )}
      </div>

      {selected && (
        <CatalogCardDialog
          card={{ id: selected.cardId, localId: selected.localId, name: selected.name, image: selected.image }}
          setId={selected.setId}
          setName={selected.setName}
          lang={selected.lang}
          photo={selected.photo}
          initialVariant={selected.variant}
          condition={selected.condition}
          strictLanguage
          readOnly={purpose === 'sort'}
          onAdded={(category, id, name) => {
            setLastAddedId(id);
            notify(`„${name}“ in „${category.name}“ übernommen`, {
              action: { label: 'Bearbeiten', run: () => editById(category, id) },
            });
            setSelected(null);
          }}
          onClose={closeSelected}
        />
      )}
      {editor}
    </div>
  );
};

export default Scanner;
