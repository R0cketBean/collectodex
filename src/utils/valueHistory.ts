import type { ValueSnapshot } from '../types/models';

/** Tageswerte der letzten `days` Tage (ohne Angabe: alle), nach Datum sortiert. */
export const historySince = (history: ValueSnapshot[], days?: number, now = new Date()): ValueSnapshot[] => {
  const sorted = [...history].sort((a, b) => a.date.localeCompare(b.date));
  if (!days) return sorted;
  const from = new Date(now);
  from.setDate(from.getDate() - days);
  const key = `${from.getFullYear()}-${String(from.getMonth() + 1).padStart(2, '0')}-${String(from.getDate()).padStart(2, '0')}`;
  return sorted.filter((s) => s.date >= key);
};

/** Punkte für das Wertverlauf-Diagramm. */
export const historyPoints = (history: ValueSnapshot[]) =>
  history.map((s) => ({
    name: new Date(`${s.date}T00:00:00`).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' }),
    wert: s.totalValue,
  }));
