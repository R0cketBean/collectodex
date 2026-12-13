import React, { useRef, useState } from 'react';
import { ArrowUpTrayIcon } from '@heroicons/react/24/outline';
import { tcgdexSource } from '../../services/cardScan';
import { matchSortRows } from '../../services/sortStackImport';
import type { CatalogLang } from '../../types/models';
import { secondaryButtonSmallClass } from '../../utils/formStyles';
import { decodeCsv, parseSortCsv, type ImportedEntry, type SortCsvProblem } from '../../utils/sortStackImport';

// CSV-Import des Sichten-Stapels: Datei wählen, Zuordnung ansehen, dann
// dazuzählen oder ersetzen. Vorher ändert sich nichts.

type Phase =
  | { kind: 'idle' }
  | { kind: 'busy' }
  | { kind: 'error'; text: string }
  | { kind: 'preview'; file: string; entries: ImportedEntry[]; problems: SortCsvProblem[] };

const cards = (n: number) => `${n} ${n === 1 ? 'Karte' : 'Karten'}`;
const sum = (list: Array<{ quantity: number }>) => list.reduce((n, e) => n + e.quantity, 0);

const SortStackImport: React.FC<{
  /** Karten, die schon im Stapel liegen. */
  stackCards: number;
  onImport: (entries: ImportedEntry[], mode: 'add' | 'replace') => void;
  /** Weitere Knöpfe in derselben Zeile. */
  children?: React.ReactNode;
}> = ({ stackCards, onImport, children }) => {
  const input = useRef<HTMLInputElement>(null);
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });

  const read = async (file: File) => {
    setPhase({ kind: 'busy' });
    try {
      const csv = parseSortCsv(decodeCsv(await file.arrayBuffer()));
      if (!csv) {
        setPhase({ kind: 'error', text: 'Das ist keine Sichten-Liste. Erwartet wird eine CSV, die hier exportiert wurde.' });
        return;
      }
      const sources = new Map<CatalogLang, ReturnType<typeof tcgdexSource>>();
      const sourceFor = (lang: CatalogLang) => {
        const source = sources.get(lang) ?? tcgdexSource(lang);
        sources.set(lang, source);
        return source;
      };
      const { entries, problems } = await matchSortRows(csv.rows, sourceFor);
      setPhase({
        kind: 'preview',
        file: file.name,
        entries,
        problems: [...csv.problems, ...problems].sort((a, b) => a.line - b.line),
      });
    } catch {
      setPhase({ kind: 'error', text: 'Der Kartenkatalog ist gerade nicht erreichbar. Es wurde nichts importiert – versuch es gleich noch einmal.' });
    }
  };

  const finish = (entries: ImportedEntry[], mode: 'add' | 'replace') => {
    onImport(entries, mode);
    setPhase({ kind: 'idle' });
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 border-t border-gray-200 px-4 py-3 dark:border-gray-700">
        <button
          type="button"
          onClick={() => input.current?.click()}
          disabled={phase.kind === 'busy'}
          className={secondaryButtonSmallClass}
        >
          <ArrowUpTrayIcon className="h-4 w-4" aria-hidden="true" />{' '}
          {phase.kind === 'busy' ? 'Karten werden zugeordnet …' : 'CSV importieren'}
        </button>
        <input
          ref={input}
          type="file"
          accept=".csv,text/csv"
          aria-label="Sichten-Liste als CSV wählen"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void read(file);
          }}
        />
        {children}
      </div>

      {phase.kind === 'error' && (
        <p role="alert" className="px-4 pb-3 text-sm text-red-600 dark:text-red-400">
          {phase.text}
        </p>
      )}

      {phase.kind === 'preview' && (
        <div
          role="region"
          aria-label="CSV-Import"
          className="mx-4 mb-3 rounded-lg border border-pokemon-blue/40 bg-blue-50 p-3 text-sm text-gray-800 dark:bg-blue-900/20 dark:text-gray-100"
        >
          <p className="font-semibold">
            {phase.file}: {cards(sum(phase.entries))} erkannt ({phase.entries.length} verschiedene)
          </p>
          {phase.problems.length > 0 && (
            <div className="mt-2">
              <p className="font-medium text-amber-700 dark:text-amber-300">
                {phase.problems.length} {phase.problems.length === 1 ? 'Zeile wird' : 'Zeilen werden'} nicht übernommen:
              </p>
              <ul className="mt-1 max-h-40 overflow-y-auto text-xs text-gray-600 dark:text-gray-300">
                {phase.problems.map((p) => (
                  <li key={p.line}>
                    Zeile {p.line}: {p.text || 'leer'} – {p.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {phase.entries.length > 0 && stackCards > 0 && (
            <p className="mt-2 text-xs text-gray-600 dark:text-gray-300">
              Im Stapel liegen schon {cards(stackCards)}. „Dazuzählen“ ergibt {cards(stackCards + sum(phase.entries))};
              stecken dieselben Karten schon im Stapel, nimm „Stapel ersetzen“, sonst zählen sie doppelt.
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            {phase.entries.length > 0 && (
              <>
                <button type="button" onClick={() => finish(phase.entries, 'add')} className={secondaryButtonSmallClass}>
                  {stackCards > 0 ? 'Dazuzählen' : 'Importieren'}
                </button>
                {stackCards > 0 && (
                  <button type="button" onClick={() => finish(phase.entries, 'replace')} className={secondaryButtonSmallClass}>
                    Stapel ersetzen
                  </button>
                )}
              </>
            )}
            <button
              type="button"
              onClick={() => setPhase({ kind: 'idle' })}
              className="px-2 text-sm text-gray-500 hover:underline dark:text-gray-400"
            >
              Abbrechen
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export default SortStackImport;
