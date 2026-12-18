import { describe, expect, it } from 'vitest';
import { addToStack, setOwnPrice, type NewStackEntry, type StackEntry } from './scanStack';
import { sortStackCsv } from './sortStack';
import { decodeCsv, importIntoStack, parseSortCsv, type ImportedEntry } from './sortStackImport';

const card = (cardId: string, extra: Partial<NewStackEntry> = {}): NewStackEntry => ({
  cardId,
  setId: 'sv01',
  setName: 'Karmesin & Purpur',
  localId: cardId.split('-')[1],
  name: `Karte ${cardId}`,
  lang: 'de',
  variant: 'normal',
  price: { trend: 0.2, low: 0.02, avg30: 0.1, reverseTrend: null, reverseLow: null, idProduct: 1 },
  ...extra,
});
const build = (...cards: NewStackEntry[]): StackEntry[] => cards.reduce<StackEntry[]>((s, c) => addToStack(s, c), []);

describe('parseSortCsv', () => {
  it('liest den eigenen Export vollständig zurück, samt eigenem Preis', () => {
    const stack = build(
      card('sv01-001', { quantity: 3, name: 'Pikachu; "ex"' }),
      card('sv01-002', { variant: 'reverse' }),
      card('M3-049', { lang: 'ja', name: 'ゲンガー' })
    );
    const csv = parseSortCsv(sortStackCsv(setOwnPrice(stack, 'de:sv01-001:normal', 1.5), 1));
    expect(csv?.problems).toEqual([]);
    const byId = Object.fromEntries((csv?.rows ?? []).map((r) => [r.cardId, r]));
    expect(byId['sv01-001']).toMatchObject({ name: 'Pikachu; "ex"', localId: '001', quantity: 3, ownPrice: 1.5, lang: 'de', variant: 'normal' });
    expect(byId['sv01-002']).toMatchObject({ variant: 'reverse' });
    expect(byId['sv01-002']).not.toHaveProperty('ownPrice');
    expect(byId['M3-049']).toMatchObject({ lang: 'ja', name: 'ゲンガー' });
  });

  it('liest den Namen aus dem Cardmarket-Link, auch nach dem Speichern in Excel', () => {
    const head = 'Name;Set;Nummer;Sprache;Reverse Holo;Anzahl;Eigener Preis (EUR);Karten-ID';
    const csv = parseSortCsv(
      [
        head,
        '"=HYPERLINK(""https://x.test/?a=1"";""Pikachu; """"ex"""""")";Karmesin & Purpur;001;DE;nein;1;;sv01-001',
        '"=hyperlink(""https://x.test/"", ""Evoli"")";Karmesin & Purpur;002;DE;nein;1;2,5;sv01-002',
        'Raupy;Karmesin & Purpur;003;DE;nein;1;;sv01-003',
      ].join('\r\n')
    );
    expect(csv?.rows.map((r) => r.name)).toEqual(['Pikachu; "ex"', 'Evoli', 'Raupy']);
    expect(csv?.rows[1].ownPrice).toBe(2.5);
    expect(csv?.rows[0]).not.toHaveProperty('ownPrice');
  });

  it('liest Dateien aus v1.3.2; der „ab“-Preis wird kein eigener Preis', () => {
    const csv = parseSortCsv(
      '﻿Name;Set;Nummer;Sprache;Reverse Holo;Anzahl;Stückpreis ab (EUR);Summe (EUR);Einstufung\r\nRaupy;Karmesin & Purpur;088;DE;nein;2;0,02;0,04;Bulk\r\n'
    );
    expect(csv?.rows).toEqual([
      { line: 2, name: 'Raupy', setName: 'Karmesin & Purpur', localId: '088', lang: 'de', variant: 'normal', quantity: 2 },
    ]);
  });

  it('meldet unbrauchbare Zeilen mit Zeilennummer statt sie zu verschlucken', () => {
    const csv = parseSortCsv('Name;Set;Nummer;Sprache;Anzahl\nA;S;1;DE;0\n\nB;S;2;FR;1\nC;;3;DE;1\nD;S;4;EN;2\n');
    expect(csv?.problems.map((p) => [p.line, p.reason])).toEqual([
      [2, 'Anzahl nicht lesbar'],
      [4, 'Sprache unbekannt'],
      [5, 'Set oder Nummer fehlt'],
    ]);
    expect(csv?.rows).toHaveLength(1);
  });

  it('lehnt fremde Dateien ab', () => {
    expect(parseSortCsv('')).toBeNull();
    expect(parseSortCsv('Datum;Betrag;Text;Konto;Ort\n1;2;3;4;5')).toBeNull();
    expect(parseSortCsv('{"app":"CollectODex"}')).toBeNull();
  });
});

describe('decodeCsv', () => {
  it('erkennt UTF-8 und die Windows-Kodierung von Excel', () => {
    expect(decodeCsv(new TextEncoder().encode('Stückpreis'))).toBe('Stückpreis');
    expect(decodeCsv(new Uint8Array([0x53, 0x74, 0xfc, 0x63, 0x6b]))).toBe('Stück');
  });
});

describe('importIntoStack', () => {
  const imported = (cardId: string, quantity: number, extra: Partial<ImportedEntry> = {}): ImportedEntry => {
    const { price: _price, ...rest } = card(cardId);
    return { ...rest, quantity, ...extra };
  };

  it('zählt dazu und lässt einen schon eingetragenen eigenen Preis stehen', () => {
    const stack = setOwnPrice(build(card('sv01-001', { quantity: 2 })), 'de:sv01-001:normal', 2);
    const next = importIntoStack(stack, [imported('sv01-001', 3, { ownPrice: 9 }), imported('sv01-002', 1, { ownPrice: 1 })], 'add');
    expect(next.find((e) => e.cardId === 'sv01-001')).toMatchObject({ quantity: 5, ownPrice: 2 });
    expect(next.find((e) => e.cardId === 'sv01-002')).toMatchObject({ quantity: 1, ownPrice: 1 });
  });

  it('ersetzt den Stapel, behält aber Preis und Foto bekannter Karten', () => {
    const stack = build(card('sv01-001', { quantity: 2, photo: 'data:image/jpeg;base64,x' }), card('sv01-003'));
    const next = importIntoStack(stack, [imported('sv01-001', 1), imported('sv01-002', 4)], 'replace');
    expect(next.map((e) => [e.cardId, e.quantity])).toEqual([['sv01-001', 1], ['sv01-002', 4]]);
    expect(next[0]).toMatchObject({ photo: 'data:image/jpeg;base64,x', price: { avg30: 0.1 } });
    expect(next[1].price).toBeUndefined();
  });
});

describe('Zustand', () => {
  it('übersteht Export und Import; Unbekanntes gilt als nicht gewählt', () => {
    const stack = build(card('sv01-001'), card('sv01-001', { condition: 'lp', ownPrice: 0.2 }));
    const csv = sortStackCsv(stack, 1);
    expect(parseSortCsv(csv)?.rows.map((r) => [r.condition, r.ownPrice])).toEqual([['lp', 0.2], [undefined, undefined]]);
    expect(parseSortCsv(csv.replace(';LP;', ';XY;'))?.rows[0].condition).toBeUndefined();
  });
});
