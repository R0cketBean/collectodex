import { describe, expect, it, vi } from 'vitest';
import {
  cardImageSources,
  cardImageUrl,
  catalogCardImageSources,
  displaySetName,
  fetchCatalog,
  fetchSet,
  fetchSetList,
  localizeSet,
  pokemonTcgIoImage,
  pokemonTcgIoSetId,
  unlistedAssetBase,
  mapLimit,
  normalizeSearch,
  setLogoSources,
  sumSetValue,
  summarizePricing,
  type CardDetail,
} from './tcgdex';

const withPricing = (
  cardmarket: Record<string, unknown> | null,
  variants: CardDetail['variants'] = { normal: true, reverse: true }
) => ({ pricing: cardmarket ? { cardmarket } : null, variants }) as Pick<CardDetail, 'pricing' | 'variants'>;

describe('summarizePricing', () => {
  it('liest Trend, Tiefstpreis und Reverse-Preis', () => {
    const p = summarizePricing(
      withPricing({ trend: 0.03, low: 0.02, avg30: 0.03, 'trend-holo': 0.16, 'low-holo': 0.02, idProduct: 1 })
    );
    expect(p).toMatchObject({ trend: 0.03, low: 0.02, reverseTrend: 0.16, reverseLow: 0.02, idProduct: 1 });
  });

  it('liest den 30-Tage-Schnitt der Reverse-Fassung', () => {
    expect(summarizePricing(withPricing({ avg30: 0.1, 'avg30-holo': 0.4 }))).toMatchObject({ avg30: 0.1, reverseAvg30: 0.4 });
  });

  it('weist ohne Reverse-Fassung keinen Reverse-Preis aus', () => {
    const p = summarizePricing(withPricing({ trend: 353.78, 'trend-holo': 123.63 }, { holo: true, firstEdition: true }));
    expect(p.trend).toBe(353.78);
    expect(p.reverseTrend).toBeNull();
  });

  it('nimmt die -holo-Felder als Reverse-Preis, wenn TCGdex die Reverse-Fassung noch nicht kennt', () => {
    const p = summarizePricing(
      withPricing({ trend: 0.02, 'trend-holo': 0.07, 'low-holo': 0.02 }, { normal: true, reverse: false, holo: false })
    );
    expect(p).toMatchObject({ trend: 0.02, reverseTrend: 0.07, reverseLow: 0.02 });
  });

  it('fällt bei fehlendem Trend auf den Durchschnitt zurück und ignoriert 0/null', () => {
    expect(summarizePricing(withPricing({ trend: 0, avg: 1.5 })).trend).toBe(1.5);
    expect(summarizePricing(withPricing({ trend: null, avg: null })).trend).toBeNull();
    expect(summarizePricing(withPricing(null)).trend).toBeNull();
  });
});

describe('sumSetValue', () => {
  it('summiert nur Karten mit Preis und rundet auf Cent', () => {
    const r = sumSetValue([withPricing({ trend: 0.1 }), withPricing({ trend: 0.2 }), withPricing(null)]);
    expect(r).toEqual({ total: 0.3, priced: 2 });
  });
});

describe('normalizeSearch', () => {
  it('ignoriert Groß-/Kleinschreibung, Akzente und Bindestriche', () => {
    expect(normalizeSearch('Glurak-ex')).toBe(normalizeSearch('glurak ex'));
    expect(normalizeSearch('Pokémon')).toBe('pokemon');
  });
});

describe('cardImageUrl', () => {
  it('hängt Qualität und Format an', () => {
    expect(cardImageUrl('https://a/de/sv/sv01/001')).toBe('https://a/de/sv/sv01/001/low.webp');
    expect(cardImageUrl(undefined)).toBeUndefined();
  });
});

describe('mapLimit', () => {
  it('hält die Reihenfolge, begrenzt die Parallelität und fängt Fehler ab', async () => {
    let running = 0;
    let peak = 0;
    const res = await mapLimit([1, 2, 3, 4, 5, 6, 7], 3, async (n) => {
      running++;
      peak = Math.max(peak, running);
      await new Promise((r) => setTimeout(r, 5));
      running--;
      if (n === 4) throw new Error('kaputt');
      return n * 10;
    });
    expect(res).toEqual([10, 20, 30, null, 50, 60, 70]);
    expect(peak).toBeLessThanOrEqual(3);
  });
});

describe('Ersatzbilder', () => {
  const de = 'https://assets.tcgdex.net/de/sv/sv03.5/006';

  it('versucht erst das deutsche, dann das englische Kartenbild', () => {
    expect(cardImageSources(de, undefined)).toEqual([
      { url: `${de}/low.webp`, lang: 'de' },
      { url: 'https://assets.tcgdex.net/en/sv/sv03.5/006/low.webp', lang: 'en' },
    ]);
  });

  it('nutzt ohne deutsches Bild das englische aus dem englischen Set', () => {
    const en = 'https://assets.tcgdex.net/en/base/base1/4';
    expect(cardImageSources(undefined, en, 'high')).toEqual([{ url: `${en}/high.webp`, lang: 'en' }]);
  });

  it('liefert ohne jede Quelle eine leere Liste', () => {
    expect(cardImageSources(undefined, undefined)).toEqual([]);
  });

  it('baut für Sets ohne Logo die englische Logo-Adresse und hängt das Symbol an', () => {
    expect(
      setLogoSources({ id: 'base1', symbol: 'https://assets.tcgdex.net/univ/base/base1/symbol' }, 'base')
    ).toEqual([
      { url: 'https://assets.tcgdex.net/en/base/base1/logo.webp', lang: 'en' },
      { url: 'https://images.pokemontcg.io/base1/logo.png', lang: 'en' },
      { url: 'https://assets.tcgdex.net/univ/base/base1/symbol.webp', lang: 'de' },
    ]);
  });

  it('stellt dem deutschen Logo das englische als Ersatz nach', () => {
    const logo = 'https://assets.tcgdex.net/de/sv/sv10.5w/logo';
    expect(setLogoSources({ id: 'sv10.5w', logo }, 'sv').map((s) => s.url)).toEqual([
      `${logo}.webp`,
      'https://assets.tcgdex.net/en/sv/sv10.5w/logo.webp',
      'https://images.pokemontcg.io/sv10pt5w/logo.png',
    ]);
  });
});

describe('fetchSet', () => {
  const respond = (body: unknown, ok = true) => ({ ok, status: ok ? 200 : 404, json: async () => body }) as Response;

  it('nimmt die englische Kartenliste, wenn die deutsche leer ist', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/de/sets/leer1')) return respond({ id: 'leer1', name: 'Deutsches Set', cards: [] });
      if (url.includes('/en/sets/leer1'))
        return respond({ id: 'leer1', name: 'English Set', cards: [{ id: 'leer1-CC001', localId: 'CC001', name: 'Blastoise' }] });
      return respond({}, false);
    });
    const set = await fetchSet('leer1');
    expect(set.name).toBe('Deutsches Set');
    expect(set.cards).toEqual([{ id: 'leer1-CC001', localId: 'CC001', name: 'Blastoise' }]);
    fetchMock.mockRestore();
  });

  it('ergänzt Promos, die in der deutschen Liste fehlen, aus der englischen', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) =>
      respond(
        String(input).includes('/de/')
          ? { id: 'promo1', name: 'MEP Black Star Promos', cards: [{ id: 'promo1-001', localId: '001', name: 'Meganie' }] }
          : { id: 'promo1', name: 'MEP Black Star Promos', cards: [{ id: 'promo1-001', localId: '001', name: 'Meganium' }, { id: 'promo1-005', localId: '005', name: 'Pikachu' }] }
      )
    );
    expect((await fetchSet('promo1')).cards.map((c) => c.name)).toEqual(['Meganie', 'Pikachu']);
    fetchMock.mockRestore();
  });

  it('fragt die englische Fassung nicht an, wenn deutsche Karten vorliegen', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      respond({ id: 'voll1', name: 'Set', cards: [{ id: 'voll1-1', localId: '1', name: 'Glurak' }] })
    );
    expect((await fetchSet('voll1')).cards).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fetchMock.mockRestore();
  });
});

describe('pokemontcg.io als Bildquelle', () => {
  it('übersetzt die Set-Kennungen', () => {
    expect(pokemonTcgIoSetId('sv03.5')).toBe('sv3pt5');
    expect(pokemonTcgIoSetId('swsh12.5gg')).toBe('swsh12pt5gg');
    expect(pokemonTcgIoSetId('sm7.5')).toBe('sm75');
    expect(pokemonTcgIoSetId('swsh4.5sv')).toBe('swsh45sv');
    expect(pokemonTcgIoSetId('sv01')).toBe('sv1');
    expect(pokemonTcgIoSetId('base1')).toBe('base1');
    expect(pokemonTcgIoSetId('swsh9tg')).toBe('swsh9tg');
    expect(pokemonTcgIoSetId('hgssp')).toBe('hsp');
    expect(pokemonTcgIoSetId('cel25cc')).toBe('cel25c');
    expect(pokemonTcgIoSetId('2019sm')).toBe('mcd19');
    expect(pokemonTcgIoSetId('tk-ex-latia')).toBe('tk1a');
    expect(pokemonTcgIoSetId('bog')).toBe('bp');
  });

  it('übersetzt abweichende Kartennummern', () => {
    expect(pokemonTcgIoImage('ecard2', 'H01')).toBe('https://images.pokemontcg.io/ecard2/H1.png');
    expect(pokemonTcgIoImage('ecard3', 'H09', 'high')).toBe('https://images.pokemontcg.io/ecard3/H9_hires.png');
    expect(pokemonTcgIoImage('ecard2', '50b')).toBe('https://images.pokemontcg.io/ecard2/50.png');
    expect(pokemonTcgIoImage('exu', 'A')).toBe('https://images.pokemontcg.io/ex10/A.png');
    expect(pokemonTcgIoImage('exu', '!')).toBe('https://images.pokemontcg.io/ex10/!.png');
    expect(pokemonTcgIoImage('exu', '%3F')).toBe('https://images.pokemontcg.io/ex10/question.png');
  });

  it('baut Bildadressen ohne führende Nullen und mit Sondernummern', () => {
    expect(pokemonTcgIoImage('sv03.5', '006')).toBe('https://images.pokemontcg.io/sv3pt5/6.png');
    expect(pokemonTcgIoImage('swsh9tg', 'TG05', 'high')).toBe('https://images.pokemontcg.io/swsh9tg/TG05_hires.png');
    expect(pokemonTcgIoImage('cel25cc', 'CC001')).toBe('https://images.pokemontcg.io/cel25c/2_A.png');
    expect(pokemonTcgIoImage('cel25cc', 'CC016', 'high')).toBe('https://images.pokemontcg.io/cel25c/15_D_hires.png');
  });

  it('hängt sie als letzte Quelle an, wenn die Karte bekannt ist', () => {
    const de = 'https://assets.tcgdex.net/de/sv/sv03.5/006';
    expect(cardImageSources(de, undefined, 'low', { setId: 'sv03.5', localId: '006' }).map((s) => s.url)).toEqual([
      `${de}/low.webp`,
      'https://assets.tcgdex.net/en/sv/sv03.5/006/low.webp',
      'https://images.pokemontcg.io/sv3pt5/6.png',
    ]);
    expect(cardImageSources(undefined, undefined, 'low', { setId: 'cel25cc', localId: 'CC002' })).toEqual([
      { url: 'https://images.pokemontcg.io/cel25c/4_A.png', lang: 'en' },
    ]);
  });
});

describe('Katalogsprachen', () => {
  it('schreibt „Classic Collection“ statt der deutschen Übersetzungen', () => {
    expect(displaySetName('Celebrations Klassische Kollektion')).toBe('Celebrations Classic Collection');
    expect(displaySetName('30 Jahre: Klassische Sammlung')).toBe('30 Jahre: Classic Collection');
    expect(displaySetName('Zenit der Könige')).toBe('Zenit der Könige');
  });

  it('nimmt für englische Sets das englische Bild und pokemontcg.io, für japanische das englische Bild mit demselben Motiv', () => {
    const en = { image: 'https://assets.tcgdex.net/en/base/base1/4', localId: '4' };
    expect(catalogCardImageSources('en', en, 'base1').map((s) => s.url)).toEqual([
      'https://assets.tcgdex.net/en/base/base1/4/low.webp',
      'https://images.pokemontcg.io/base1/4.png',
    ]);
    const ja = { image: 'https://assets.tcgdex.net/ja/SV/SV2a/201', localId: '201' };
    expect(catalogCardImageSources('ja', ja, 'SV2a', 'high')).toEqual([
      { url: 'https://assets.tcgdex.net/ja/SV/SV2a/201/high.webp', lang: 'ja' },
    ]);
    // Vintage ohne eigenes Bild: Bisasam aus dem Grundset.
    expect(catalogCardImageSources('ja', { localId: '001' }, 'PMCG1')).toEqual([
      { url: 'https://assets.tcgdex.net/en/base/base1/44/low.webp', lang: 'en' },
    ]);
  });

  it('versucht Bilder, die TCGdex hat, aber in den Kartendaten nicht nennt', () => {
    const first = (lang: 'de' | 'en' | 'ja', setId: string, localId: string) =>
      catalogCardImageSources(lang, { localId }, setId)[0];
    expect(first('ja', 'SM1M', '040')).toEqual({ url: 'https://assets.tcgdex.net/ja/SM/SM1M/040/low.webp', lang: 'ja' });
    expect(first('ja', 'S8b', '150').url).toBe('https://assets.tcgdex.net/ja/S/S8b/150/low.webp');
    expect(first('ja', 'SV5M', '050').url).toBe('https://assets.tcgdex.net/ja/SV/SV5M/050/low.webp');
    expect(first('ja', 'M4', '042').url).toBe('https://assets.tcgdex.net/ja/M/M4/042/low.webp');
    expect(first('de', 'base2', '1').url).toBe('https://assets.tcgdex.net/de/base/base2/1/low.webp');
    expect(first('en', 'mep', '002').url).toBe('https://assets.tcgdex.net/en/me/mep/002/low.webp');
  });

  it('nennt jede Adresse nur einmal, das genannte Bild zuerst', () => {
    const image = 'https://assets.tcgdex.net/ja/SM/SM1M/040';
    expect(catalogCardImageSources('ja', { image, localId: '040' }, 'SM1M')).toEqual([{ url: `${image}/low.webp`, lang: 'ja' }]);
  });

  it('nimmt für deutsche und englische Karten ohne Bild einen Nachdruck mit demselben Motiv', () => {
    // „Gelbes A“: Die Karte steht bei pokemontcg.io in ihrem ursprünglichen Set.
    for (const lang of ['de', 'en'] as const) {
      const last = catalogCardImageSources(lang, { localId: '24a' }, 'xya').at(-1);
      expect(last).toEqual({ url: 'https://images.pokemontcg.io/xy4/24a.png', lang: 'en' });
    }
    expect(catalogCardImageSources('en', { localId: '24a' }, 'xya', 'high').at(-1)?.url).toBe(
      'https://images.pokemontcg.io/xy4/24a_hires.png'
    );
  });

  it('gleicht die vertauschten Bildnummern bei M1S aus', () => {
    const file = (localId: string) => unlistedAssetBase('ja', 'M1S', localId)?.split('/').at(-1);
    expect(['056', '057', '063', '064', '079', '080', '081', '087', '089', '090', '092'].map(file)).toEqual([
      '056', '078', '084', '057', '072', undefined, '085', '074', '076', '091', '077',
    ]);
    // Jede Datei gehört zu genau einer Karte; 080 hat keine.
    const all = Array.from({ length: 92 }, (_, i) => file(String(i + 1).padStart(3, '0'))).filter(Boolean);
    expect(new Set(all).size).toBe(91);
    expect(unlistedAssetBase('ja', 'M1L', '060')?.endsWith('/M1L/060')).toBe(true);
  });

  it('zeigt für japanische Sets kein englisches Ersatzlogo', () => {
    expect(setLogoSources({ id: 'SV2a', symbol: 'https://assets.tcgdex.net/univ/SV/SV2a/symbol' }, 'SV', 'ja')).toEqual([
      { url: 'https://assets.tcgdex.net/univ/SV/SV2a/symbol.webp', lang: 'ja' },
    ]);
  });
});

describe('Englische Namen japanischer Sets', () => {
  it('zeigt den englischen Namen und behält den japanischen', () => {
    expect(localizeSet({ id: 'SV2a', name: 'ポケモンカード151' }, 'ja')).toEqual({
      id: 'SV2a',
      name: 'Pokémon Card 151',
      originalName: 'ポケモンカード151',
    });
  });

  it('lässt Sets ohne Eintrag und andere Sprachen unverändert', () => {
    expect(localizeSet({ id: 'CS1a', name: 'トリプレットビート' }, 'ja')).toEqual({ id: 'CS1a', name: 'トリプレットビート' });
    // Dieselbe Kennung in einer anderen Sprache bekommt keinen Namen aus der japanischen Tabelle.
    expect(localizeSet({ id: 'SV2a', name: 'Something' }, 'en').name).toBe('Something');
    expect(localizeSet({ id: 'cel25c', name: 'Celebrations Klassische Kollektion' }, 'de').name).toBe(
      'Celebrations Classic Collection'
    );
  });

  it('zeigt im Katalog englische Seriennamen, echte Sets und das neueste zuerst', async () => {
    const serie = {
      id: 'S',
      name: '剣と盾',
      sets: ['S8b', 'CS1a', 'S1W', 'S12', 'S8'].map((id) => ({ id, name: id, cardCount: { total: 1, official: 1 } })),
    };
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(
      async (url) =>
        ({ ok: true, status: 200, json: async () => (String(url).endsWith('/series') ? [serie] : serie) }) as Response
    );
    const [first] = await fetchCatalog('ja');
    expect(first.name).toBe('Sword & Shield');
    expect(first.sets.map((s) => s.id)).toEqual(['S12', 'S8b', 'S8', 'S1W']);
    fetchMock.mockRestore();
  });

  it('nennt für Scarlet & Violet das richtige Startjahr', async () => {
    const serie = { id: 'SV', name: 'x', releaseDate: '2024-08-30', sets: [{ id: 'SV1S', name: 'x', cardCount: { total: 1, official: 1 } }] };
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(
      async (url) =>
        ({ ok: true, status: 200, json: async () => (String(url).endsWith('/series') ? [serie] : serie) }) as Response
    );
    vi.resetModules();
    const fresh = await import('./tcgdex');
    expect((await fresh.fetchCatalog('ja'))[0].releaseDate).toBe('2022-11-29');
    fetchMock.mockRestore();
  });

  it('liefert für die Setliste englischen Namen, japanischen Namen und Cardmarket-Schreibweisen', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(
      async () =>
        ({
          ok: true,
          status: 200,
          json: async () => [
            { id: 'SV8a', name: 'テラスタルフェスex' },
            { id: 'CS1a', name: 'トリプレットビート' },
            { id: 'SM1+', name: 'サン＆ムーン' },
            { id: 'M99', name: '新しいセット' },
          ],
        }) as Response
    );
    expect(await fetchSetList('ja')).toEqual([
      { id: 'SV8a', names: ['Terastal Fest ex', 'テラスタルフェスex', 'Terastal Festival ex'] },
      { id: 'M99', names: ['新しいセット'] },
    ]);
    fetchMock.mockRestore();
  });
});

describe('Hinterlegte Kartenlisten japanischer Sets', () => {
  const mockSets = (cards: unknown[]) =>
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      const path = String(url);
      const set = { id: 'S6a', name: 'イーブイヒーローズ', cardCount: { total: 69, official: 69 }, serie: { id: 'S', name: 'x' }, cards };
      const body = path.endsWith('/sets') ? [set] : path.includes('/sets/') ? set : path.includes('/cards?') ? [] : { id: 'S6a-002', localId: '002', name: 'von TCGdex' };
      return { ok: true, status: 200, json: async () => body } as Response;
    });
  const fresh = async () => {
    vi.resetModules();
    localStorage.clear();
    return import('./tcgdex');
  };

  it('füllt ein leeres Set samt geheimer Karten und zählt sie mit', async () => {
    const fetchMock = mockSets([]);
    const api = await fresh();
    const set = await api.fetchSet('S6a', 'ja');
    expect(set.cards).toHaveLength(87);
    expect(set.cards[1]).toEqual({ id: 'S6a-002', localId: '002', name: 'リーフィアV' });
    expect(set.cardCount).toEqual({ total: 87, official: 69 });
    expect((await api.fetchSetSummaries('ja'))[0].cardCount.total).toBe(87);
    expect((await api.fetchCard('S6a-002', undefined, 'ja')).name).toBe('リーフィアV');
    // Preise sind unbekannt, der Link führt trotzdem zum richtigen Produkt.
    const price = api.summarizePricing(await api.fetchCard('S6a-085', undefined, 'ja'));
    expect(price).toMatchObject({ trend: null, low: null, idProduct: 566238 });
    expect(api.cardmarketProductUrl(price.idProduct, 'ブラッキーV', 'language=7')).toBe('https://www.cardmarket.com/de/Pokemon/Products?idProduct=566238&language=7');
    expect((await api.searchCardsByName('ブラッキー', 'ja')).map((c) => c.id)).toContain('S6a-085');
    expect(api.catalogCardImageSources('ja', set.cards[84], 'S6a')[0].url).toBe('https://assets.tcgdex.net/ja/S/S6a/085/low.webp');
    // Andere Sprachen bleiben unberührt.
    expect((await api.fetchSet('S6a', 'en')).cards).toEqual([]);
    fetchMock.mockRestore();
  });

  it('ergänzt den Preis aus der Preisübersicht von Cardmarket', async () => {
    const fetchMock = mockSets([]);
    const file = '{"version":1,"createdAt":"2026-12-31T02:45:54+0100","priceGuides":[{"idProduct":566238,"idCategory":51,"avg":268.33,"low":94.9,"trend":203.72,"avg1":197.5,"avg7":248.12,"avg30":172.95,"trend-holo":5}]}';
    window.electronAPI = { readPriceGuide: async (start: number, length: number) => ({ text: file.slice(start, start + length), total: file.length }) } as unknown as typeof window.electronAPI;
    try {
      const api = await fresh();
      expect(api.summarizePricing(await api.fetchCard('S6a-085', undefined, 'ja'))).toMatchObject({ low: 94.9, trend: 203.72, avg30: 172.95, reverseTrend: null, idProduct: 566238, updated: '2026-12-31T02:45:54+01:00' });
      // Nicht in der Übersicht: kein Preis, aber der Link bleibt.
      expect(api.summarizePricing(await api.fetchCard('S6a-001', undefined, 'ja'))).toMatchObject({ low: null, idProduct: 565751 });
    } finally {
      delete window.electronAPI;
      fetchMock.mockRestore();
    }
  });

  it('nimmt die Karten von TCGdex, sobald es welche gibt', async () => {
    const fetchMock = mockSets([{ id: 'S6a-002', localId: '002', name: 'von TCGdex' }]);
    const api = await fresh();
    expect((await api.fetchSet('S6a', 'ja')).cards).toHaveLength(1);
    expect((await api.fetchCard('S6a-002', undefined, 'ja')).name).toBe('von TCGdex');
    fetchMock.mockRestore();
  });
});
