// Decklisten aktueller Turniere von Limitless (https://docs.limitlesstcg.com/developer).
// Turniere und Platzierungen sind dort ohne Schlüssel abrufbar, 50 Anfragen in
// 5 Minuten. Ein Durchlauf braucht höchstens 15 und läuft einmal am Tag; es
// gehen keine Daten der Sammlung hinaus.

import { summarizeDecks, type Decklist, type MetaData } from '../utils/metaUsage';

const API_ROOT = 'https://play.limitlesstcg.com/api';
const DAY = 24 * 60 * 60 * 1000;
const PAGES = 3;
const PAGE_SIZE = 100;
/** Nur Turniere der letzten drei Wochen, frühestens einen halben Tag nach Beginn. */
const MAX_AGE = 21 * DAY;
const MIN_AGE = DAY / 2;
const MIN_PLAYERS = 50;
const MAX_TOURNAMENTS = 12;
/** Mit weniger Decks sagen Prozentwerte nichts aus. */
const MIN_DECKS = 200;

export interface TournamentBrief {
  id: string;
  date: string;
  players: number;
}

interface Standing {
  decklist?: Decklist | null;
}

const getJson = async <T>(path: string): Promise<T> => {
  const response = await fetch(`${API_ROOT}${path}`);
  if (!response.ok) throw new Error(`Limitless antwortet mit ${response.status}`);
  return (await response.json()) as T;
};

/** Die größten abgeschlossenen Turniere der letzten Wochen. */
export const pickTournaments = (all: TournamentBrief[], now: number): TournamentBrief[] =>
  all
    .filter((t) => {
      const age = now - Date.parse(t.date);
      return t.players >= MIN_PLAYERS && age >= MIN_AGE && age <= MAX_AGE;
    })
    .sort((a, b) => b.players - a.players)
    .slice(0, MAX_TOURNAMENTS);

export const fetchMeta = async (now = Date.now()): Promise<MetaData> => {
  const all = new Map<string, TournamentBrief>();
  for (let page = 1; page <= PAGES; page++) {
    const part = await getJson<TournamentBrief[]>(
      `/tournaments?game=PTCG&format=STANDARD&limit=${PAGE_SIZE}&page=${page}`
    );
    for (const t of part) all.set(t.id, t);
    // Neueste zuerst: Reicht die Seite weit genug zurück, genügt sie.
    if (part.length < PAGE_SIZE || part.some((t) => now - Date.parse(t.date) > MAX_AGE)) break;
  }
  const lists: Decklist[] = [];
  let tournaments = 0;
  // Nacheinander, um den Dienst nicht zu belasten; ein einzelner Ausfall zählt nicht.
  for (const t of pickTournaments([...all.values()], now)) {
    const standings = await getJson<Standing[]>(`/tournaments/${encodeURIComponent(t.id)}/standings`).catch(() => []);
    const found = standings.flatMap((s) => (s.decklist ? [s.decklist] : []));
    if (found.length === 0) continue;
    tournaments++;
    lists.push(...found);
  }
  if (lists.length < MIN_DECKS) throw new Error('Zu wenige Decklisten');
  return summarizeDecks(lists, tournaments, now);
};
