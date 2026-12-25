import React, { useEffect, useRef, useState } from 'react';
import { primaryButtonClass, secondaryButtonClass, selectClass } from '../../utils/formStyles';
import { countStack, type ListReport, type StackChoice } from '../../utils/mergeCollection';
import type { MergePlan, StackChoices, StackPlan } from '../../hooks/useCollectionSync';
import Overlay from '../common/Overlay';

// Vorschau vor dem Einspielen einer Sicherung (#172): Was käme neu dazu, was
// würde geändert oder gelöscht, und wo haben beide Seiten geändert?

const NAMES_SHOWN = 100;

const Names: React.FC<{ label: string; names: string[]; tone?: string }> = ({ label, names, tone = '' }) =>
  names.length === 0 ? null : (
    <details>
      <summary className={`cursor-pointer py-1 ${tone}`}>
        <strong className="tabular-nums">{names.length}</strong> {label}
      </summary>
      <ul className="mb-2 ml-4 max-h-40 list-disc overflow-y-auto pl-4 text-gray-500 dark:text-gray-400">
        {names.slice(0, NAMES_SHOWN).map((name, i) => (
          <li key={i}>{name}</li>
        ))}
        {names.length > NAMES_SHOWN && <li>und {names.length - NAMES_SHOWN} weitere</li>}
      </ul>
    </details>
  );

const DELETE_TONE = 'text-red-700 dark:text-red-300';

const isQuiet = (r: ListReport) =>
  r.added.length + r.updated.length + r.deleted.length + r.localNewer.length + r.staysDeleted.length === 0;

const Section: React.FC<{ title: string; report: ListReport }> = ({ title, report }) =>
  isQuiet(report) ? null : (
    <section>
      <h3 className="font-medium text-gray-900 dark:text-gray-100">{title}</h3>
      <Names label="neu" names={report.added} />
      <Names label="aktualisiert" names={report.updated} />
      <Names label="hier gelöscht" names={report.deleted} tone={DELETE_TONE} />
      <Names label="hier neuer – bleibt, wie es ist" names={report.localNewer} />
      <Names label="hier schon gelöscht – kommt nicht zurück" names={report.staysDeleted} />
      <Names
        label="auf beiden Seiten geändert, die spätere Fassung gilt"
        names={report.conflicts.map((c) => `${c.name} – ${c.winner === 'remote' ? 'Fassung des anderen Geräts' : 'Fassung von hier'}`)}
        tone="text-amber-700 dark:text-amber-300"
      />
    </section>
  );

const CHOICES: { value: StackChoice; label: (s: StackPlan) => string }[] = [
  { value: 'append', label: (s) => `Anhängen (dann ${countStack(s.local) + countStack(s.remote)} Karten)` },
  { value: 'replace', label: (s) => `Durch die Datei ersetzen (${countStack(s.remote)} Karten)` },
  { value: 'keep', label: (s) => `Nicht übernehmen (bleibt bei ${countStack(s.local)})` },
];

export interface MergeDialogProps {
  plan: MergePlan;
  busy: boolean;
  onMerge: (choices: StackChoices) => void;
  /** Fehlt beim gemeinsamen Ordner: Dort wird nur zusammengeführt. */
  onReplace?: () => void;
  onClose: () => void;
  /** Eigene Einleitung statt der für eine Datei. */
  title?: string;
  intro?: React.ReactNode;
  confirmLabel?: string;
}

const MergeDialog: React.FC<MergeDialogProps> = ({
  plan,
  busy,
  onMerge,
  onReplace,
  onClose,
  title = 'Mit deiner Sammlung zusammenführen?',
  intro,
  confirmLabel = 'Zusammenführen',
}) => {
  const { result, stacks, incoming } = plan;
  const { items, categories, wishes, owned } = result.report;
  const [choices, setChoices] = useState<StackChoices>(() => Object.fromEntries(stacks.map((s) => [s.id, s.suggested])));
  const mainRef = useRef<HTMLButtonElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    mainRef.current?.focus();
    return () => previous?.focus?.();
  }, []);

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape' && !busy) {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key !== 'Tab') return;
    // Der Fokus bleibt im Dialog.
    const focusable = [...(boxRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled), select, summary') ?? [])];
    const edge = event.shiftKey ? focusable[0] : focusable[focusable.length - 1];
    if (focusable.length > 0 && document.activeElement === edge) {
      event.preventDefault();
      (event.shiftKey ? focusable[focusable.length - 1] : focusable[0]).focus();
    }
  };

  return (
    <Overlay>
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="merge-title"
      onKeyDown={onKeyDown}
    >
      <div className="fixed inset-0 bg-gray-900/50" onClick={() => !busy && onClose()} aria-hidden="true" />
      <div
        ref={boxRef}
        className="relative flex max-h-full w-full max-w-xl flex-col rounded-xl bg-white shadow-2xl ring-1 ring-black/10 dark:bg-gray-800 dark:ring-white/10"
      >
        <div className="space-y-4 overflow-y-auto p-6 text-sm text-gray-700 dark:text-gray-200">
          <div>
            <h2 id="merge-title" className="text-lg font-semibold text-gray-900 dark:text-gray-100">
              {title}
            </h2>
            <p className="mt-1 text-gray-600 dark:text-gray-300">
              {intro ?? (
                <>
                  {incoming.exportedAt && `Stand der Datei: ${new Date(incoming.exportedAt).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })}. `}
                  Je Eintrag gilt die spätere Änderung. Was in der Datei nur fehlt, bleibt erhalten.
                </>
              )}
            </p>
          </div>

          {!result.changed && <p>Die Datei bringt keine Änderungen an Sammlung, Wunschliste und Katalog.</p>}
          <Section title="Einträge" report={items} />
          <Section title="Kategorien" report={categories} />
          <Section title="Wunschliste" report={wishes} />
          {owned.added + owned.removed > 0 && (
            <section>
              <h3 className="font-medium text-gray-900 dark:text-gray-100">Häkchen im Katalog</h3>
              <p className="py-1">
                {[owned.added > 0 && `${owned.added} kommen dazu`, owned.removed > 0 && `${owned.removed} fallen weg`]
                  .filter(Boolean)
                  .join(', ')}
              </p>
            </section>
          )}

          {stacks.map((s) => (
            <section key={s.id}>
              <label htmlFor={`merge-${s.id}`} className="font-medium text-gray-900 dark:text-gray-100">
                {s.name} im Kartenscanner
              </label>
              <p className="py-1">
                Hier {countStack(s.local)} Karten, in der Datei {countStack(s.remote)}.
              </p>
              <select
                id={`merge-${s.id}`}
                className={selectClass}
                value={choices[s.id]}
                onChange={(e) => setChoices((c) => ({ ...c, [s.id]: e.target.value as StackChoice }))}
              >
                {CHOICES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label(s)}
                  </option>
                ))}
              </select>
            </section>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-gray-200 p-4 dark:border-gray-700">
          {onReplace && (
            <button
              type="button"
              onClick={onReplace}
              disabled={busy}
              className="mr-auto text-sm text-red-700 underline disabled:opacity-50 dark:text-red-300"
            >
              Stattdessen alles ersetzen …
            </button>
          )}
          <button type="button" onClick={onClose} disabled={busy} className={secondaryButtonClass}>
            Abbrechen
          </button>
          <button ref={mainRef} type="button" onClick={() => onMerge(choices)} disabled={busy} className={primaryButtonClass}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
    </Overlay>
  );
};

export default MergeDialog;
