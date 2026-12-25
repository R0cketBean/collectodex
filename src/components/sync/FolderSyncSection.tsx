import React, { useState } from 'react';
import { ArrowPathIcon } from '@heroicons/react/24/outline';
import { useFeedback } from '../../context/FeedbackContext';
import { useFolderSync } from '../../hooks/useFolderSync';
import { isMobileApp } from '../../utils/platform';
import { primaryButtonClass, secondaryButtonClass } from '../../utils/formStyles';
import { countStack } from '../../utils/mergeCollection';
import type { FolderSyncOutcome } from '../../utils/folderSync';
import MergeDialog from './MergeDialog';

// Einrichten und Stand des Abgleichs über den gemeinsamen Ordner. Dieselbe
// Ansicht in den Einstellungen am Mac/PC und auf der Abgleich-Seite am iPhone.

const when = (iso: string) => new Date(iso).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' });
const linkButton = 'min-h-[2.75rem] text-sm underline disabled:opacity-50 sm:min-h-0';
const STACK_NAMES = { sortStack: 'Sichten-Stapel', scanStack: 'Sammel-Stapel' } as const;

/** Was gerade nicht vollständig ist – nie stillschweigend übergehen. */
const hints = ({ waiting, broken, newer, missingImages, failedImages }: FolderSyncOutcome): string[] =>
  [
    waiting > 0 && 'Der Stand eines anderen Geräts wird noch aus der Cloud geladen.',
    missingImages > 0 &&
      `${missingImages} ${missingImages === 1 ? 'Bild fehlt' : 'Bilder fehlen'} hier noch. Sie kommen nach, sobald das andere Gerät sie hochgeladen hat.`,
    failedImages > 0 && `${failedImages} ${failedImages === 1 ? 'Bild ließ' : 'Bilder ließen'} sich nicht in den Ordner legen. Der nächste Abgleich versucht es erneut.`,
    newer > 0 && 'Ein anderes Gerät nutzt eine neuere Version der App. Bitte aktualisiere sie hier.',
    broken > 0 && 'Eine Datei im Ordner ist unlesbar und wurde ausgelassen.',
  ].filter((h): h is string => Boolean(h));

const FolderSyncSection: React.FC = () => {
  const sync = useFolderSync();
  const { confirm } = useFeedback();
  const [preview, setPreview] = useState(false);
  const { settings, folder, phase, outcome, progress } = sync;
  const muted = 'text-sm text-gray-500 dark:text-gray-400';

  if (!sync.supported) {
    return <p className={`mt-1 ${muted}`}>Der Abgleich steht nur in der installierten App zur Verfügung.</p>;
  }

  const error = sync.error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{sync.error}</p>;

  if (!settings.connected) {
    return (
      <div className="mt-1 space-y-4">
        <p className={muted}>
          Wähle auf jedem Gerät einmal denselben Ort, am einfachsten iCloud Drive selbst. Die App legt dort einen Ordner
          „CollectODex-Abgleich“ an. Danach gleichen sich deine Geräte von selbst ab: Einträge, Bilder, Wunschliste und Häkchen im
          Katalog.
        </p>
        <p className={muted}>
          {isMobileApp()
            ? 'So geht es: „Durchsuchen“ antippen, „iCloud Drive“ öffnen, dann oben rechts „Öffnen“.'
            : 'Unter Windows brauchst du dafür „iCloud für Windows“.'}
        </p>
        {error}
        <button type="button" onClick={() => void sync.connect()} className={primaryButtonClass}>
          Ordner wählen
        </button>
      </div>
    );
  }

  const handleDisconnect = async () => {
    const yes = await confirm({
      title: 'Abgleich beenden?',
      message: 'Deine Sammlung bleibt auf diesem Gerät, wie sie ist. Der Ordner und die anderen Geräte bleiben unberührt.',
      confirmLabel: 'Beenden',
    });
    if (yes) await sync.disconnect();
  };

  const handleUndo = async () => {
    const yes = await confirm({
      title: 'Letzte Übernahme zurücknehmen?',
      message:
        'Die Sammlung ist danach wieder auf dem Stand direkt davor. Was du seitdem auf diesem Gerät geändert hast, geht verloren. Der Abgleich wird angehalten, bis du ihn fortsetzt.',
      confirmLabel: 'Zurücknehmen',
      danger: true,
    });
    if (yes) await sync.undo();
  };

  const ask = outcome?.ask;
  const running = phase === 'running';
  const status = settings.paused
    ? 'Angehalten'
    : running
      ? progress
        ? `Lade Bilder … ${progress.done} von ${progress.total}`
        : 'Gleiche ab …'
      : ask
        ? 'Wartet auf deine Bestätigung'
        : settings.lastSync
          ? `Zuletzt abgeglichen: ${when(settings.lastSync)}`
          : 'Noch nicht abgeglichen';

  return (
    <div className="mt-2 space-y-4">
      <div>
        <p className="font-medium text-gray-900 dark:text-gray-100" aria-live="polite">{status}</p>
        <p className={`mt-0.5 break-words ${muted}`}>
          {folder ? `Ordner: ${folder.name}${folder.available ? '' : ' (gerade nicht erreichbar)'}` : 'Ordner nicht gefunden'}
        </p>
      </div>

      {error}

      {ask && !settings.paused && (
        <div className="rounded-lg bg-blue-50 p-4 text-sm text-gray-800 dark:bg-gray-700 dark:text-gray-100">
          <p>
            {ask.reason === 'first'
              ? `Gefunden: ${ask.devices.map((d) => d.name).join(', ')}. Sieh dir vor der ersten Übernahme an, was sich hier ändert.`
              : `Ungewöhnlich viel würde gelöscht: ${ask.result.report.items.deleted.length} Einträge. Bitte prüfe das kurz.`}
          </p>
          <button type="button" onClick={() => setPreview(true)} className={`mt-3 ${primaryButtonClass}`}>
            Ansehen
          </button>
        </div>
      )}

      {outcome && !ask && outcome.devices.length > 0 && (
        <ul className={muted}>
          {outcome.devices.map((d) => (
            <li key={d.id}>
              {d.name}: Stand vom {when(d.exportedAt)}
            </li>
          ))}
        </ul>
      )}
      {outcome && !ask && outcome.devices.length === 0 && outcome.waiting === 0 && (
        <p className={muted}>Noch kein anderes Gerät im Ordner. Wähle dort denselben Ordner, dann geht es von selbst weiter.</p>
      )}

      {outcome && hints(outcome).map((hint) => (
        <p key={hint} className="text-sm text-amber-700 dark:text-amber-300">{hint}</p>
      ))}

      {outcome?.stackOffers.map((offer) => (
        <div key={`${offer.device.id}-${offer.id}`} className="rounded-lg bg-gray-50 p-4 text-sm text-gray-800 dark:bg-gray-700 dark:text-gray-100">
          <p>
            {STACK_NAMES[offer.id]} von {offer.device.name}: {countStack(offer.stack)} Karten
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-4">
            <button type="button" className={secondaryButtonClass} onClick={() => void sync.takeStack(offer, offer.choice)}>
              {offer.choice === 'append' ? 'An den Stapel hier anhängen' : 'Hier weiterbearbeiten'}
            </button>
            <button type="button" className={linkButton} onClick={() => void sync.takeStack(offer, 'keep')}>
              Ausblenden
            </button>
          </div>
        </div>
      ))}

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        {settings.paused ? (
          <button type="button" onClick={() => void sync.setPaused(false)} className={primaryButtonClass}>
            Fortsetzen
          </button>
        ) : (
          <button type="button" onClick={() => void sync.syncNow()} disabled={running} className={secondaryButtonClass}>
            <ArrowPathIcon className={`h-5 w-5 ${running ? 'animate-spin' : ''}`} aria-hidden="true" />
            Jetzt abgleichen
          </button>
        )}
        {!settings.paused && (
          <button type="button" className={linkButton} onClick={() => void sync.setPaused(true)}>
            Anhalten
          </button>
        )}
        <button type="button" className={linkButton} onClick={() => void sync.connect()} disabled={running}>
          Anderer Ordner
        </button>
        <button type="button" className={linkButton} onClick={() => void handleDisconnect()} disabled={running}>
          Beenden
        </button>
      </div>

      {sync.undoAt && (
        <button type="button" className={`${linkButton} text-gray-600 dark:text-gray-300`} onClick={() => void handleUndo()} disabled={running}>
          Übernahme vom {when(sync.undoAt)} zurücknehmen
        </button>
      )}

      {preview && ask && (
        <MergeDialog
          plan={{ incoming: { data: ask.devices[0].data, exportedAt: ask.devices[0].exportedAt }, result: ask.result, stacks: [] }}
          busy={running}
          title={ask.reason === 'first' ? 'Mit deinen Geräten abgleichen?' : 'So viel löschen?'}
          intro="Je Eintrag gilt die spätere Änderung. Was auf einem Gerät nur fehlt, bleibt erhalten."
          confirmLabel={ask.reason === 'first' ? 'Abgleichen' : 'Übernehmen'}
          onMerge={() => {
            setPreview(false);
            void sync.approve();
          }}
          onClose={() => setPreview(false)}
        />
      )}
    </div>
  );
};

export default FolderSyncSection;
