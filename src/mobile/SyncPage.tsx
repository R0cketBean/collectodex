import React, { useRef, useState } from 'react';
import FolderSyncSection from '../components/sync/FolderSyncSection';
import MergeDialog from '../components/sync/MergeDialog';
import { useCollectionActions } from '../context/CollectionContext';
import { useFeedback } from '../context/FeedbackContext';
import { loadBackupExtras } from '../hooks/backupExtras';
import { useCollectionSync, type MergePlan, type StackChoices } from '../hooks/useCollectionSync';
import { validateBackup, wrapBackup } from '../utils/backup';
import { secondaryButtonClass } from '../utils/formStyles';
import { inlineItemImages } from '../utils/imageStorage';
import PageHeader from './PageHeader';
import { panelClass, SectionTitle } from './ui';

/** Abgleich mit Mac und PC: gemeinsamer Ordner, sonst eine Datei von Hand. */
const SyncPage: React.FC = () => {
  const { exportData } = useCollectionActions();
  const { notify, confirm } = useFeedback();
  const { plan: planMerge, merge, undo, undoAt } = useCollectionSync();
  const [plan, setPlan] = useState<MergePlan | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const attempt = async (task: () => Promise<void>, problem: string) => {
    setBusy(true);
    try {
      await task();
    } catch (error) {
      console.error(problem, error);
      notify(problem, { kind: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const send = () =>
    attempt(async () => {
      const data = exportData();
      const items = await inlineItemImages(data.items);
      const json = JSON.stringify(wrapBackup({ ...data, items, ...(await loadBackupExtras()) }));
      await window.electronAPI?.shareBackup?.('collectodex-export.json', json);
    }, 'Der Stand ließ sich nicht senden.');

  const read = (file: File | undefined) => {
    if (!file) return;
    void attempt(async () => {
      let parsed: unknown = null;
      try {
        parsed = JSON.parse(await file.text());
      } catch {
        // Meldet die Prüfung darunter als ungültige Datei.
      }
      const checked = validateBackup(parsed);
      if (checked.ok) setPlan(await planMerge(checked));
      else notify('Das ist keine Sicherung von CollectODex.', { kind: 'error' });
    }, 'Die Datei ließ sich nicht lesen.');
  };

  const handleMerge = (choices: StackChoices) =>
    attempt(async () => {
      if (!plan) return;
      const { missingImages, stacksSaved } = await merge(plan, choices);
      setPlan(null);
      if (!stacksSaved) notify('Der Stapel des Kartenscanners ließ sich nicht speichern.', { kind: 'error' });
      else if (missingImages > 0) notify(`Eingelesen. ${missingImages} Bilder fehlen, weil sie nicht in der Datei waren.`, { kind: 'info' });
      else notify('Der Stand ist eingelesen.', { kind: 'success' });
    }, 'Die Datei ließ sich nicht einlesen.');

  const handleUndo = async () => {
    const yes = await confirm({
      title: 'Eingelesene Datei zurücknehmen?',
      message: 'Die Sammlung ist danach wieder auf dem Stand direkt davor. Was du seitdem geändert hast, geht verloren.',
      confirmLabel: 'Zurücknehmen',
      danger: true,
    });
    if (yes) await attempt(async () => void (await undo()), 'Das ließ sich nicht zurücknehmen.');
  };

  return (
    <div className="px-2">
      <PageHeader title="Abgleich" back="/mehr" />
      <section className={`${panelClass} p-4`}>
        <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">Gemeinsamer Ordner</h2>
        <FolderSyncSection />
      </section>

      <SectionTitle>Ohne gemeinsamen Ordner</SectionTitle>
      <section className={`${panelClass} space-y-4 p-4`}>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Schick deinen Stand als Datei an den Mac oder PC, z. B. mit AirDrop, und lies ihn dort unter „Import/Export“ ein. Umgekehrt
          öffnest du hier eine Datei, die du am Rechner als JSON exportiert hast.
        </p>
        <div className="flex flex-wrap gap-3">
          <button type="button" onClick={() => void send()} disabled={busy} className={secondaryButtonClass}>
            Stand senden
          </button>
          <button type="button" onClick={() => input.current?.click()} disabled={busy} className={secondaryButtonClass}>
            Datei einlesen
          </button>
          <input
            ref={input}
            type="file"
            accept=".json,application/json"
            className="hidden"
            aria-label="Sicherung einlesen"
            onChange={(e) => {
              read(e.target.files?.[0]);
              // Dieselbe Datei soll sich noch einmal auswählen lassen.
              e.target.value = '';
            }}
          />
        </div>
        {undoAt && (
          <button type="button" onClick={() => void handleUndo()} disabled={busy} className="min-h-[2.75rem] text-sm text-gray-600 underline dark:text-gray-300">
            Datei vom {new Date(undoAt).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })} zurücknehmen
          </button>
        )}
      </section>

      {plan && <MergeDialog plan={plan} busy={busy} onMerge={(c) => void handleMerge(c)} onClose={() => setPlan(null)} />}
    </div>
  );
};

export default SyncPage;
