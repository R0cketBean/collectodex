// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchMeta, pickTournaments } from './limitless';

const NOW = Date.parse('2026-12-13T12:00:00Z');
const daysAgo = (days: number) => new Date(NOW - days * 86_400_000).toISOString();
const tournament = (id: string, players: number, days: number) => ({ id, players, date: daysAgo(days) });
const standings = (count: number) =>
  Array.from({ length: count }, () => ({ decklist: { trainer: [{ name: 'Counter Catcher', count: 2 }] } }));

const answer = (routes: Record<string, unknown>) =>
  vi.fn(async (url: string) => {
    const hit = Object.entries(routes).find(([part]) => url.includes(part));
    return hit ? new Response(JSON.stringify(hit[1])) : new Response('', { status: 500 });
  });

describe('pickTournaments', () => {
  it('nimmt große, abgeschlossene Turniere der letzten drei Wochen, größte zuerst', () => {
    const all = [tournament('klein', 20, 3), tournament('läuft', 400, 0.1), tournament('alt', 900, 30), tournament('a', 60, 2), tournament('b', 300, 10)];
    expect(pickTournaments(all, NOW).map((t) => t.id)).toEqual(['b', 'a']);
  });
});

describe('fetchMeta', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('wertet die Decklisten aus; der Ausfall eines Turniers stört nicht', async () => {
    const fetch = answer({
      '/tournaments?': [tournament('a', 300, 2), tournament('kaputt', 200, 2)],
      '/tournaments/a/standings': [...standings(250), { decklist: null }, {}],
    });
    vi.stubGlobal('fetch', fetch);
    const meta = await fetchMeta(NOW);
    expect(meta).toMatchObject({ at: NOW, decks: 250, tournaments: 1 });
    expect(Object.values(meta.uses)).toEqual([{ share: 1, copies: 2 }]);
  });

  it('liefert bei zu wenigen Decklisten lieber nichts', async () => {
    vi.stubGlobal('fetch', answer({ '/tournaments?': [tournament('a', 60, 2)], '/standings': standings(60) }));
    await expect(fetchMeta(NOW)).rejects.toThrow();
  });
});

describe('loadMeta', () => {
  const KEY = 'collectodex_meta_usage';
  const old = { at: NOW - 3 * 86_400_000, decks: 999, tournaments: 5, uses: {} };
  beforeEach(() => {
    localStorage.clear();
    vi.resetModules();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('fragt am selben Tag nicht noch einmal ab', async () => {
    const fetch = answer({ '/tournaments?': [tournament('a', 300, 2)], '/standings': standings(250) });
    vi.stubGlobal('fetch', fetch);
    const { loadMeta } = await import('../hooks/useMetaUsage');
    await Promise.all([loadMeta(NOW), loadMeta(NOW)]);
    await loadMeta(NOW + 3_600_000);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(JSON.parse(localStorage.getItem(KEY) ?? '{}').decks).toBe(250);
  });

  it('behält ohne Netz den letzten Stand und fragt nicht sofort wieder', async () => {
    localStorage.setItem(KEY, JSON.stringify(old));
    const fetch = vi.fn(async () => Promise.reject(new TypeError('offline')));
    vi.stubGlobal('fetch', fetch);
    const { loadMeta } = await import('../hooks/useMetaUsage');
    expect((await loadMeta(NOW))?.decks).toBe(999);
    expect((await loadMeta(NOW + 1000))?.decks).toBe(999);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
