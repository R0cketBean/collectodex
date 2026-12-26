import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUturnRightIcon, CameraIcon } from '@heroicons/react/24/outline';
import { createAutoCapture, toGray } from '../../utils/autoCapture';
import { coerceZoom, formatZoom, MAX_ZOOM, MIN_ZOOM, ZOOM_STEP, zoomCrop } from '../../utils/cameraZoom';
import { createRotationTracker, rotateSquare } from '../../utils/frameRotation';
import { isMac, isMobileApp, isWindows } from '../../utils/platform';
import { inputClass, labelClass, primaryButtonClass } from '../../utils/formStyles';
import { useAutoHold } from './useAutoHold';

// Kartenscanner, Live-Kamera (#169): zeigt das Kamerabild – am liebsten vom
// iPhone über die Integrierte Kamera (Continuity Camera) – und löst
// automatisch aus, sobald eine Karte ruhig im Bild liegt. Erkannt wird wie
// beim Foto im Hauptprozess (Mac: Apple Vision, Windows: PaddleOCR); das Bild verlässt den Rechner nicht.

interface LiveCameraProps {
  /** Während eine Aufnahme ausgewertet wird oder eine Karte offen ist, nicht erneut auslösen. */
  paused: boolean;
  onCapture: (dataUrl: string, shot: CameraShot) => void;
  /** iPhone: Regler (Zoom, Kamera, Automatik) nur auf Wunsch zeigen, damit das Ergebnis Platz hat. */
  showControls?: boolean;
}

/** Woher die Aufnahme stammt, und Rückmeldungen nach dem Lesen. */
export interface CameraShot {
  /** Von selbst ausgelöst, nicht über „Jetzt scannen“. */
  auto: boolean;
  /** Die gelesene Karte steht erst nach so vielen Vierteldrehungen aufrecht. */
  turned: (turns: number) => void;
  /** Nichts lesbar – die Automatik versucht es noch einmal. */
  unreadable: () => void;
}

const DEVICE_KEY = 'collectodex_scanner_camera';
const ROTATION_KEY = 'collectodex_scanner_rotation';
const STABILIZE_KEY = 'collectodex_scanner_stabilize';
const ZOOM_KEY = 'collectodex_scanner_zoom';
// Quadratische Proben: Dreht das iPhone sein Bild, tauscht es Breite und
// Höhe – im Quadrat ist das genau eine Drehung (utils/frameRotation.ts).
const SAMPLE = 48;
const SAMPLE_MS = 200;

const readStoredDevice = () => {
  try {
    return localStorage.getItem(DEVICE_KEY);
  } catch {
    return null;
  }
};
const storeDevice = (id: string) => {
  try {
    localStorage.setItem(DEVICE_KEY, id);
  } catch {
    // Nur eine Bequemlichkeit.
  }
};

type Rotation = 0 | 90 | 180 | 270;
const readRotation = (): Rotation => {
  try {
    const value = Number(localStorage.getItem(ROTATION_KEY));
    return value === 90 || value === 180 || value === 270 ? value : 0;
  } catch {
    return 0;
  }
};

const readZoom = (): number => {
  try {
    return coerceZoom(localStorage.getItem(ZOOM_KEY));
  } catch {
    return MIN_ZOOM;
  }
};

/** Bildgröße nach dem Drehen: bei 90° und 270° sind Breite und Höhe vertauscht. */
const rotatedSize = (w: number, h: number, rotation: Rotation) => (rotation % 180 === 0 ? [w, h] : [h, w]);

const WINDOWS_CAMERA_HINT =
  'Kein Zugriff auf die Kamera. Erlaube ihn in den Windows-Einstellungen unter „Datenschutz und Sicherheit“ → „Kamera“, auch für Desktop-Apps, und öffne den Scanner erneut.';

const cameraError = (e: unknown) => {
  const name = e instanceof DOMException ? e.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    if (isMobileApp()) return 'Kein Zugriff auf die Kamera. Erlaube ihn in den iPhone-Einstellungen unter „Apps“ → „CollectODex“ und öffne den Scanner erneut.';
    if (isWindows()) return WINDOWS_CAMERA_HINT;
    return 'Kein Zugriff auf die Kamera. Erlaube ihn in den Systemeinstellungen unter „Datenschutz & Sicherheit“ → „Kamera“ für CollectODex und öffne den Scanner erneut.';
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'Keine Kamera gefunden.';
  // Windows meldet eine gesperrte Kamera genauso wie eine belegte.
  if (name === 'NotReadableError' && isWindows()) {
    return 'Die Kamera lässt sich nicht öffnen. Entweder nutzt sie gerade ein anderes Programm, oder der Zugriff ist in den Windows-Einstellungen unter „Datenschutz und Sicherheit“ → „Kamera“ gesperrt.';
  }
  if (name === 'NotReadableError') return 'Die Kamera wird gerade von einem anderen Programm verwendet.';
  return 'Die Kamera konnte nicht gestartet werden.';
};

const LiveCamera: React.FC<LiveCameraProps> = ({ paused, onCapture, showControls = true }) => {
  const box = useRef<HTMLDivElement>(null);
  const onHold = useAutoHold(box);
  const video = useRef<HTMLVideoElement>(null);
  const sampleCanvas = useRef<HTMLCanvasElement | null>(null);
  const autoCapture = useRef(createAutoCapture({ width: SAMPLE, handheld: isMobileApp() }));
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  // Gewünschte Kamera (Wechsel startet neu) und die tatsächlich laufende.
  const [deviceId, setDeviceId] = useState<string | null>(readStoredDevice);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [auto, setAuto] = useState(true);
  // Von Hand gedreht – das iPhone dreht sein Bild je nach Haltung selbst.
  const [rotation, setRotationState] = useState<Rotation>(readRotation);
  const rotationRef = useRef(rotation);
  // Drehungen des iPhones selbst erkennen und zurückdrehen.
  const [stabilize, setStabilize] = useState(() => {
    try {
      return localStorage.getItem(STABILIZE_KEY) !== '0';
    } catch {
      return true;
    }
  });
  const tracker = useRef(createRotationTracker(SAMPLE));

  const setRotation = useCallback((next: Rotation) => {
    rotationRef.current = next;
    setRotationState(next);
    try {
      localStorage.setItem(ROTATION_KEY, String(next));
    } catch {
      // Nur eine Bequemlichkeit.
    }
  }, []);
  /** Anzeige und Aufnahme weiterdrehen; dieselbe Karte löst danach nicht noch einmal aus. */
  const turnBy = useCallback(
    (turns: number) => {
      setRotation(((rotationRef.current + turns * 90) % 360) as Rotation);
      autoCapture.current.remap((frame) => rotateSquare(frame, SAMPLE, turns));
      tracker.current.reset();
    },
    [setRotation]
  );
  // Digitaler Zoom: Anzeige, Aufnahme und Automatik nutzen nur die Bildmitte.
  const [zoom, setZoomState] = useState(readZoom);
  const setZoom = (value: string) => {
    const next = coerceZoom(value);
    setZoomState(next);
    // Das Bild ist jetzt ein anderes. Eine liegende Karte wird noch einmal
    // gelesen (vorher vielleicht unlesbar), im Stapel aber nicht doppelt gezählt.
    autoCapture.current.reset();
    tracker.current.reset();
    try {
      localStorage.setItem(ZOOM_KEY, String(next));
    } catch {
      // Nur eine Bequemlichkeit.
    }
  };
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refreshDevices = useCallback(async () => {
    const all = await navigator.mediaDevices.enumerateDevices().catch(() => [] as MediaDeviceInfo[]);
    const cams = all.filter((d) => d.kind === 'videoinput');
    setDevices(cams);
    return cams;
  }, []);

  // Kamera starten bzw. wechseln.
  useEffect(() => {
    const el = video.current;
    let stream: MediaStream | null = null;
    let cancelled = false;
    setReady(false);
    setError(null);
    autoCapture.current.reset();
    tracker.current.reset();

    const start = async () => {
      try {
        let cams = await refreshDevices();
        // Ohne gespeicherte Wahl das iPhone nehmen, falls es da ist.
        const id =
          deviceId && cams.some((c) => c.deviceId === deviceId)
            ? deviceId
            : (cams.find((c) => /iphone/i.test(c.label))?.deviceId ?? null);
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            // Auf dem iPhone selbst: ohne gespeicherte Wahl die Rückkamera.
            ...(id ? { deviceId: { exact: id } } : isMobileApp() ? { facingMode: { ideal: 'environment' } } : {}),
            // Möglichst hoch aufgelöst: Set-Code und Nummer sind winzig gedruckt.
            width: { ideal: 3840 },
            height: { ideal: 2160 },
          },
        });
        if (cancelled) return;
        // Erst nach der Freigabe kennt der Browser die Gerätenamen.
        cams = await refreshDevices();
        const active = stream.getVideoTracks()[0]?.getSettings().deviceId || null;
        if (!id) {
          const phone = cams.find((c) => /iphone/i.test(c.label));
          if (phone && phone.deviceId !== active) {
            setDeviceId(phone.deviceId);
            return;
          }
        }
        setActiveId(active && cams.some((c) => c.deviceId === active) ? active : id);
        if (el) {
          el.srcObject = stream;
          await el.play().catch(() => undefined);
          setReady(true);
        }
      } catch (e) {
        if (!cancelled) setError(cameraError(e));
      }
    };
    void start();

    return () => {
      cancelled = true;
      stream?.getTracks().forEach((t) => t.stop());
      if (el) el.srcObject = null;
    };
  }, [deviceId, refreshDevices]);

  // iPhone kommt in die Nähe oder geht: Liste aktualisieren.
  useEffect(() => {
    const onChange = () => void refreshDevices();
    navigator.mediaDevices.addEventListener('devicechange', onChange);
    return () => navigator.mediaDevices.removeEventListener('devicechange', onChange);
  }, [refreshDevices]);

  const capture = useCallback((auto: boolean) => {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const canvas = document.createElement('canvas');
    const crop = zoomCrop(v.videoWidth, v.videoHeight, zoom);
    [canvas.width, canvas.height] = rotatedSize(crop.width, crop.height, rotation);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    // Aufnahme so drehen wie die Anzeige.
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((rotation * Math.PI) / 180);
    ctx.drawImage(v, crop.x, crop.y, crop.width, crop.height, -crop.width / 2, -crop.height / 2, crop.width, crop.height);
    if (!auto) autoCapture.current.captured();
    onCapture(canvas.toDataURL('image/jpeg', 0.92), {
      auto,
      turned: (turns) => {
        // Nur, wenn sich seit der Aufnahme nichts gedreht hat – sonst gilt die Lage nicht mehr.
        if (stabilize && rotationRef.current === rotation) turnBy(turns);
      },
      unreadable: () => autoCapture.current.retry(),
    });
  }, [onCapture, rotation, stabilize, turnBy, zoom]);

  // Takt: kleine Probe des Kamerabilds, so gedreht wie die Anzeige.
  // 1. Drehung ausgleichen: Hat das iPhone sein Bild gedreht, zurückdrehen.
  // 2. Automatisch auslösen, sobald die Karte ruhig liegt. Ausgewertet wird
  //    die ausgeglichene Probe – eine nur gedrehte Karte gilt nicht als neue.
  useEffect(() => {
    if (!ready) return;
    const watchRotation = stabilize;
    const watchStill = auto && !paused;
    if (!watchRotation && !watchStill) return;
    const timer = window.setInterval(() => {
      const v = video.current;
      if (!v || !v.videoWidth) return;
      sampleCanvas.current ??= Object.assign(document.createElement('canvas'), { width: SAMPLE, height: SAMPLE });
      const ctx = sampleCanvas.current.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      const crop = zoomCrop(v.videoWidth, v.videoHeight, zoom);
      ctx.drawImage(v, crop.x, crop.y, crop.width, crop.height, 0, 0, SAMPLE, SAMPLE);
      const raw = toGray(ctx.getImageData(0, 0, SAMPLE, SAMPLE).data);
      let turns = rotationRef.current / 90;
      if (watchRotation) {
        const next = tracker.current.feed(raw, v.videoHeight > v.videoWidth, turns);
        if (next !== turns) {
          turns = next;
          setRotation((next * 90) as Rotation);
        }
      }
      if (watchStill && !onHold() && autoCapture.current.feed(rotateSquare(raw, SAMPLE, turns))) capture(true);
    }, SAMPLE_MS);
    return () => window.clearInterval(timer);
  }, [ready, auto, paused, stabilize, capture, setRotation, zoom, onHold]);

  const mobile = isMobileApp();
  const adjust = (
    <>
      <label className="mt-3 flex items-center gap-3 text-sm text-gray-700 dark:text-gray-300">
        Zoom
        <input
          type="range"
          min={MIN_ZOOM}
          max={MAX_ZOOM}
          step={ZOOM_STEP}
          value={zoom}
          onChange={(e) => setZoom(e.target.value)}
          aria-valuetext={formatZoom(zoom)}
          title="Vergrößert die Bildmitte. Mehr Schärfe bringt nur ein kleinerer Abstand zur Karte."
          className="min-w-0 flex-1 accent-pokemon-blue"
        />
        <span className="w-10 text-right tabular-nums">{formatZoom(zoom)}</span>
      </label>

      {devices.length > 1 && (
        <label className="mt-3 block">
          <span className={labelClass}>Kamera</span>
          <select
            className={`mt-1 ${inputClass}`}
            value={activeId ?? deviceId ?? ''}
            onChange={(e) => {
              storeDevice(e.target.value);
              setDeviceId(e.target.value);
            }}
          >
            {devices.map((d, i) => (
              <option key={d.deviceId} value={d.deviceId}>
                {d.label || `Kamera ${i + 1}`}
              </option>
            ))}
          </select>
        </label>
      )}
    </>
  );
  const toggles = (
    <>
        <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
          <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} className="rounded" />
          Automatisch
        </label>
        <label
          className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300"
          title="Richtet das Bild auf, wenn das iPhone es dreht oder die Karte quer liegt"
        >
          <input
            type="checkbox"
            checked={stabilize}
            onChange={(e) => {
              setStabilize(e.target.checked);
              tracker.current.reset();
              try {
                localStorage.setItem(STABILIZE_KEY, e.target.checked ? '1' : '0');
              } catch {
                // Nur eine Bequemlichkeit.
              }
            }}
            className="rounded"
          />
          Drehung ausgleichen
        </label>
    </>
  );

  return (
    <div>
      {mobile && showControls && (
        <div className="mb-3">
          {adjust}
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">{toggles}</div>
        </div>
      )}
      {/* iPhone: nur so hoch, dass das Ergebnis darunter ohne Scrollen zu sehen ist. */}
      <div
        ref={box}
        className={`relative aspect-[3/4] overflow-hidden rounded-xl bg-gray-900 ${mobile ? 'mx-auto w-[min(100%,39dvh)]' : 'w-full'}`}
      >
        {/* Bei 90°/270° tauschen Breite und Höhe (Rahmen 3:4), damit das gedrehte Bild ihn füllt. */}
        <video
          ref={video}
          muted
          playsInline
          aria-label="Kamerabild"
          className="absolute left-1/2 top-1/2 object-cover"
          style={{
            width: rotation % 180 === 0 ? '100%' : '133.334%',
            height: rotation % 180 === 0 ? '100%' : '75%',
            // Tailwind begrenzt Videos sonst auf 100 % Breite.
            maxWidth: 'none',
            transform: `translate(-50%, -50%) rotate(${rotation}deg) scale(${zoom})`,
          }}
        />
        {ready && (
          <button
            type="button"
            onClick={() => turnBy(1)}
            title="Bild drehen"
            aria-label={`Bild drehen (jetzt ${rotation}°)`}
            className="absolute right-2 top-2 rounded-full bg-black/50 p-2 text-white hover:bg-black/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <ArrowUturnRightIcon className="h-5 w-5" aria-hidden="true" />
          </button>
        )}
        {mobile && ready && (
          <button
            type="button"
            onClick={() => capture(false)}
            disabled={paused}
            aria-label="Jetzt scannen"
            className="absolute bottom-2 right-2 z-10 rounded-full bg-pokemon-blue p-3 text-white shadow-lg disabled:opacity-50"
          >
            <CameraIcon className="h-6 w-6" aria-hidden="true" />
          </button>
        )}
        {/* Rahmen als Hilfe zum Ausrichten. */}
        {ready && (
          <div
            className={`pointer-events-none absolute left-1/2 top-1/2 aspect-[63/88] h-[82%] -translate-x-1/2 -translate-y-1/2 rounded-lg border-2 ${
              paused ? 'border-pokemon-blue' : 'border-white/70'
            }`}
            aria-hidden="true"
          />
        )}
        {!ready && !error && (
          <div className="absolute inset-0 flex items-center justify-center text-sm text-gray-300">
            Kamera wird gestartet …
          </div>
        )}
        {error && (
          <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-gray-100">
            {error}
          </div>
        )}
      </div>

      {!mobile && (
        <>
          {adjust}
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
            <button type="button" onClick={() => capture(false)} disabled={!ready || paused} className={`flex-1 ${primaryButtonClass}`}>
              <CameraIcon className="h-4 w-4" aria-hidden="true" /> Jetzt scannen
            </button>
            {toggles}
          </div>
          <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
            {auto
              ? 'Lege die Karte in den Rahmen und halte still – der Scanner löst von selbst aus. Für die nächste Karte einfach tauschen.'
              : 'Lege die Karte in den Rahmen und klicke auf „Jetzt scannen“.'}{' '}
            {isMac() &&
              'iPhone als Kamera: iPhone in die Nähe des Macs legen (gleiche Apple-ID, WLAN und Bluetooth an), dann erscheint es in der Kameraliste.'}
          </p>
        </>
      )}
    </div>
  );
};

export default LiveCamera;
