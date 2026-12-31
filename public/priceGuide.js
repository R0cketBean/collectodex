// Liest Ausschnitte der Preisübersicht, die Cardmarket als Datei bereitstellt.
// Die Adresse steht fest: Das Fenster bestimmt nur, welcher Ausschnitt kommt.
// Gegenstück am iPhone: readPriceGuide in ios/App/App/NativePlugin.swift.

const PRICE_GUIDE_URL = 'https://downloads.s3.cardmarket.com/productCatalog/priceGuide/price_guide_6.json';
const MAX_LENGTH = 256 * 1024;
const TIMEOUT_MS = 15_000;

const readPriceGuide = async (start, length, fetchFn = fetch) => {
  if (!Number.isSafeInteger(start) || start < 0 || !Number.isSafeInteger(length) || length < 1 || length > MAX_LENGTH) {
    throw new Error('Ungültiger Ausschnitt.');
  }
  const response = await fetchFn(PRICE_GUIDE_URL, {
    headers: { Range: `bytes=${start}-${start + length - 1}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const total = Number(/\/(\d+)$/.exec(response.headers.get('content-range') ?? '')?.[1]);
  // Ohne Teilabruf käme die ganze Datei: dann lieber keine Preise.
  if (response.status !== 206 || !total) {
    await response.body?.cancel?.();
    throw new Error(`Preisübersicht nicht lesbar (${response.status}).`);
  }
  return { text: await response.text(), total };
};

module.exports = { readPriceGuide, PRICE_GUIDE_URL, MAX_LENGTH };
