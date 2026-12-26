// @vitest-environment node
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

// Teile der Windows-Texterkennung, die ohne Modelle und OpenCV prüfbar sind.
// Das Ganze prüft scripts/scan-test.mjs in der gepackten App.
const require = createRequire(import.meta.url);
const { decodeCtc, splitSetCode } = require('../../native/win-ocr/recognizer.js');
const { orderCorners } = require('../../native/win-ocr/scan.js');

describe('splitSetCode', () => {
  it.each([
    ['SVPEN 177', 'SVP EN 177'],
    ['G SVIDE 123/198', 'G SVI DE 123/198'],
    ['PALEN', 'PAL EN'],
  ])('trennt Set-Code und Sprache: %s', (text, expected) => {
    expect(splitSetCode(text)).toBe(expected);
  });

  it.each(['SVI DE 123/198', '123/198', 'Glumanda', 'Entwickelt sich aus', 'ENERGIE'])('lässt „%s“ unverändert', (text) => {
    expect(splitSetCode(text)).toBe(text);
  });
});

describe('decodeCtc', () => {
  const dict = ['', 'a', 'b', ' '];
  const steps = (...picks: number[]) => picks.flatMap((p) => dict.map((_, i) => (i === p ? 0.8 : 0.05)));

  it('fasst Wiederholungen zusammen und trennt an Leerstellen', () => {
    const { text, confidence } = decodeCtc(steps(1, 1, 0, 1, 2, 2, 3, 2), 8, 4, dict);
    expect(text).toBe('aab b');
    expect(confidence).toBeCloseTo(0.8);
  });

  it('liefert ohne Zeichen leeren Text', () => {
    expect(decodeCtc(steps(0, 0), 2, 4, dict)).toEqual({ text: '', confidence: 0 });
  });
});

describe('orderCorners', () => {
  it('sortiert die Ecken einer aufrechten Karte', () => {
    const { quad, turns, w, h } = orderCorners([[63, 88], [0, 0], [0, 88], [63, 0]]);
    expect(quad).toEqual([[0, 0], [63, 0], [63, 88], [0, 88]]);
    expect([turns, w, h]).toEqual([0, 63, 88]);
  });

  it('dreht eine quer liegende Karte ins Hochformat', () => {
    const { quad, turns, w, h } = orderCorners([[0, 0], [88, 0], [88, 63], [0, 63]]);
    // Im Uhrzeigersinn gedreht wird unten links zu oben links.
    expect(quad).toEqual([[0, 63], [0, 0], [88, 0], [88, 63]]);
    expect([turns, w, h]).toEqual([1, 63, 88]);
  });
});
