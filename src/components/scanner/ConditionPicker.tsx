import React from 'react';
import { CARD_CONDITIONS, conditionOf, isCardCondition, type CardCondition } from '../../utils/cardCondition';

// Zustand einer Karte beim Sichten. Ohne Auswahl gilt für den Cardmarket-Link
// der Mindestzustand aus den Einstellungen.

interface Props {
  name: string;
  value: CardCondition | undefined;
  onChange: (value: CardCondition | undefined) => void;
}

/** Knopfreihe für die große Anzeige; ein zweiter Klick nimmt die Auswahl zurück. */
export const ConditionButtons: React.FC<Props> = ({ name, value, onChange }) => (
  <div role="group" aria-label={`Zustand von ${name}`} className="flex flex-wrap items-center gap-1.5 text-sm">
    <span className="mr-1">Zustand</span>
    {CARD_CONDITIONS.map((c) => {
      const active = c.code === value;
      return (
        <button
          key={c.code}
          type="button"
          aria-pressed={active}
          aria-label={c.label}
          title={active ? `${c.label} – klicken, um die Auswahl zurückzunehmen` : c.label}
          onClick={() => onChange(active ? undefined : c.code)}
          className={`rounded-md border px-2 py-0.5 font-semibold ${
            active ? 'border-white bg-white text-gray-900 ring-2 ring-pokemon-blue' : 'border-current opacity-80 hover:opacity-100'
          }`}
        >
          {c.short}
        </button>
      );
    })}
  </div>
);

/** Kleine Auswahl für eine Stapelzeile. */
export const ConditionSelect: React.FC<Props> = ({ name, value, onChange }) => (
  <select
    value={value ?? ''}
    aria-label={`Zustand von ${name}`}
    title={value ? `Zustand: ${conditionOf(value).label}` : 'Zustand wählen (sonst gilt der aus den Einstellungen)'}
    onChange={(e) => onChange(isCardCondition(e.target.value) ? e.target.value : undefined)}
    className={`w-14 flex-shrink-0 rounded border bg-white px-1 py-0.5 text-xs font-semibold dark:bg-gray-900 ${
      value
        ? 'border-pokemon-blue text-gray-900 dark:text-gray-100'
        : 'border-gray-300 text-gray-500 dark:border-gray-600 dark:text-gray-400'
    }`}
  >
    <option value="">–</option>
    {CARD_CONDITIONS.map((c) => (
      <option key={c.code} value={c.code} title={c.label}>
        {c.short}
      </option>
    ))}
  </select>
);
