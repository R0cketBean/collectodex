// @vitest-environment node
import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';
import { readPrices } from './cardmarketPrices';

const { readPriceGuide, PRICE_GUIDE_URL, MAX_LENGTH } = createRequire(import.meta.url)('../../public/priceGuide.js');

// 20.000 Produkte (5, 10, 15 …), der Preis entspricht der Nummer.
const entries = Array.from({ length: 20_000 }, (_, i) => {
  const id = (i + 1) * 5;
  return `{"idProduct":${id},"idCategory":51,"avg":${id},"low":${id},"trend":${id}.5,"avg1":null,"avg7":null,"avg30":1,"avg-holo":null,"low-holo":null,"trend-holo":9,"avg1-holo":null,"avg7-holo":null,"avg30-holo":null}`;
});
const file = `{"version":1,"createdAt":"2026-12-31T02:45:54+0100","priceGuides":[${entries.join(',')}]}`;
const reader = () => vi.fn(async (start: number, length: number) => ({ text: file.slice(start, start + length), total: file.length }));

describe('Preise aus der Preisübersicht', () => {
  it('findet jede Karte, auch am Anfang, am Ende und über Abschnittsgrenzen hinweg', async () => {
    const ids = [5, 10, 50_000, 50_005, 99_995, 100_000, ...Array.from({ length: 300 }, (_, i) => 60_000 + i * 5)];
    const prices = await readPrices(ids, reader());
    expect([...prices.keys()].sort((a, b) => a - b)).toEqual([...ids].sort((a, b) => a - b));
    for (const [id, price] of prices) expect(price.low).toBe(id);
    expect(prices.get(5)).not.toHaveProperty('trend-holo');
  });

  it('lädt für ein Set nur einen kleinen Ausschnitt', async () => {
    const read = reader();
    await readPrices(Array.from({ length: 80 }, (_, i) => 70_000 + i * 5), read);
    const bytes = read.mock.calls.reduce((sum, [, length]) => sum + length, 0);
    expect(bytes).toBeLessThan(150 * 1024);
    expect(file.length).toBeGreaterThan(4_000_000);
  });

  it('lässt unbekannte Produkte weg', async () => {
    expect((await readPrices([7, 200_000], reader())).size).toBe(0);
    expect((await readPrices([], reader())).size).toBe(0);
  });
});

describe('Abruf im Hauptprogramm', () => {
  const answer = (status: number, headers = {}) => vi.fn(async () => new Response('abc', { status, headers }));

  it('fragt nur die feste Adresse und nur den Ausschnitt ab', async () => {
    const fetchFn = answer(206, { 'content-range': 'bytes 10-12/999' });
    expect(await readPriceGuide(10, 3, fetchFn)).toEqual({ text: 'abc', total: 999 });
    expect(fetchFn).toHaveBeenCalledWith(PRICE_GUIDE_URL, expect.objectContaining({ headers: { Range: 'bytes=10-12' } }));
  });

  it('lehnt ungültige Ausschnitte und vollständige Antworten ab', async () => {
    for (const [start, length] of [[-1, 5], [0, 0], [0, MAX_LENGTH + 1], ['0', 5], [0.5, 5]]) await expect(readPriceGuide(start, length, answer(206))).rejects.toThrow('Ungültig');
    await expect(readPriceGuide(0, 5, answer(200))).rejects.toThrow('200');
  });
});
