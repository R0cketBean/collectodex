// Prüft den Kartenscanner in der gepackten App (Mac und Windows): Fotos über
// die Oberfläche ablegen, die App muss die richtige Karte als sicheren Treffer
// vorschlagen. Unter Windows dazu die Kamera (mit Chromiums Testkamera): Video
// ist für die App erlaubt, alles andere bleibt gesperrt.
//
//   node scripts/scan-test.mjs [Pfad zur gepackten App]
//
// Die Kartenbilder kommen beim Test von TCGdex und werden im Fenster zu Fotos
// zusammengesetzt (gedreht, auf einem Untergrund). Braucht deshalb Netz.

import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, requireApp, sleep, waitFor, waitForApp } from './lib/packaged-app.mjs';

const log = (message) => console.log(`[scannertest] ${message}`);
const isWindows = process.platform === 'win32';
// Der Mac übersetzt sein Modell beim ersten Mal, das dauert bis zu zwei Minuten.
const FIRST_SCAN_MS = 180_000;
const SCAN_MS = 90_000;

const CARDS = [
  { lang: 'de', image: 'de/sv/sv04.5/131', name: 'Pikachu', number: '131', angle: 5, type: 'image/jpeg' },
  // Steht auf dem Kopf und kommt als WebP.
  { lang: 'en', image: 'en/me/me02/036', name: 'Mismagius ex', number: '036', angle: 176, type: 'image/webp' },
  { lang: 'ja', image: 'ja/SV/SV3/134', name: 'リザードンex', number: '134', angle: -4, type: 'image/jpeg' },
];

const download = async (url) => {
  let lastError;
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return Buffer.from(await response.arrayBuffer());
    } catch (error) {
      lastError = error;
      await sleep(attempt * 2000);
    }
  }
  throw new Error(`Kartenbild nicht geladen (${url}): ${lastError.message}`);
};

/** Legt im Fenster ein Foto der Karte in das Dateifeld des Scanners. */
const dropPhoto = (dataUrl, { angle, type }) => `(async () => {
  const card = new Image();
  card.src = ${JSON.stringify(dataUrl)};
  await card.decode();
  const canvas = Object.assign(document.createElement('canvas'), { width: 1500, height: 2000 });
  const ctx = canvas.getContext('2d');
  const wood = ctx.createLinearGradient(0, 0, 1500, 2000);
  wood.addColorStop(0, '#6b4a30');
  wood.addColorStop(1, '#4a3220');
  ctx.fillStyle = wood;
  ctx.fillRect(0, 0, 1500, 2000);
  ctx.translate(770, 980);
  ctx.rotate(${angle} * Math.PI / 180);
  ctx.drawImage(card, -483, -675, 966, 1350);
  const blob = await new Promise((done) => canvas.toBlob(done, ${JSON.stringify(type)}, 0.88));
  const files = new DataTransfer();
  files.items.add(new File([blob], 'karte', { type: blob.type }));
  const input = document.querySelector('input[type="file"]');
  if (!input) return 'Dateifeld fehlt';
  input.files = files.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
  return 'ok';
})()`;

/** Zustand der Seite: der große Treffer und eine Fehlermeldung, falls vorhanden. */
const BEST_MATCH = `[...document.querySelectorAll('button')].map((b) => b.innerText)
  .find((text) => /Sicherer Treffer|Bester Treffer/.test(text)) ?? null`;

const tryMedia = (constraints) => `navigator.mediaDevices.getUserMedia(${JSON.stringify(constraints)}).then(
  (stream) => { stream.getTracks().forEach((t) => t.stop()); return 'erlaubt'; },
  (error) => error.name
)`;

const checkCamera = async (app) => {
  const video = await app.evaluate(tryMedia({ video: true }));
  if (video !== 'erlaubt') throw new Error(`Die Kamera ist gesperrt: ${video}`);
  for (const constraints of [{ audio: true }, { audio: true, video: true }]) {
    const result = await app.evaluate(tryMedia(constraints));
    if (result !== 'NotAllowedError') throw new Error(`Mikrofon müsste gesperrt sein, war aber: ${result}`);
  }
  log('Kamera: Video erlaubt, Mikrofon gesperrt');
};

const openScanner = async (app, lang) => {
  // Jede Karte auf einer frischen Seite, damit kein alter Treffer zählt.
  await app.evaluate(`(() => {
    localStorage.setItem('collectodex_scanner_mode', 'photo');
    localStorage.setItem('collectodex_scanner_lang', ${JSON.stringify(lang)});
    window.location.hash = '#/';
  })()`);
  await waitFor('Menüpunkt „Kartenscanner“', () =>
    app.evaluate(`!document.querySelector('input[type="file"]') && !!document.querySelector('a[href*="#/scanner"]')`)
  );
  await app.evaluate(`document.querySelector('a[href*="#/scanner"]').click()`);
  await waitFor('Scanner geöffnet', () => app.evaluate(`!!document.querySelector('input[type="file"]')`));
};

const main = async () => {
  const executable = requireApp(process.argv[2]);
  const images = await Promise.all(
    CARDS.map(async (card) => `data:image/webp;base64,${(await download(`https://assets.tcgdex.net/${card.image}/high.webp`)).toString('base64')}`)
  );
  const userData = mkdtempSync(join(tmpdir(), 'collectodex-scannertest-'));
  let app;
  try {
    app = await launch(executable, userData, isWindows ? ['--use-fake-device-for-media-stream'] : []);
    await waitForApp(app);
    if (isWindows) await checkCamera(app);

    for (const [i, card] of CARDS.entries()) {
      await openScanner(app, card.lang);
      const started = Date.now();
      const dropped = await app.evaluate(dropPhoto(images[i], card));
      if (dropped !== 'ok') throw new Error(dropped);
      const text = await waitFor(`Treffer für ${card.name}`, () => app.evaluate(BEST_MATCH), i === 0 ? FIRST_SCAN_MS : SCAN_MS).catch(
        async (error) => {
          throw new Error(`${error.message}\n--- Seite ---\n${(await app.evaluate('document.body.innerText')).slice(0, 3000)}`);
        }
      );
      const summary = text.replace(/\s+/g, ' ').slice(0, 120);
      if (!text.includes('Sicherer Treffer') || !text.includes(card.name) || !text.includes(card.number)) {
        throw new Error(`Falscher oder unsicherer Treffer für ${card.name} (${card.number}): ${summary}`);
      }
      log(`${card.lang}: ${card.name} ${card.number} erkannt nach ${Date.now() - started} ms (mit Katalogsuche)`);
    }
    await app.close();
    app = null;

    const logFile = join(userData, 'logs', 'collectodex.log');
    if (existsSync(logFile)) {
      const errors = readFileSync(logFile, 'utf8').split('\n').filter((line) => /\[main\] ERROR/.test(line) && /scanner|Texterkennung/i.test(line));
      if (errors.length > 0) throw new Error(`Fehler im Protokoll:\n${errors.slice(0, 5).join('\n')}`);
    }
    log('Bestanden.');
  } catch (error) {
    if (app) {
      console.error(`--- Ausgabe der App ---\n${app.output.join('').slice(-4000)}`);
      await app.close().catch(() => undefined);
    }
    throw error;
  } finally {
    rmSync(userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
  }
};

main().catch((error) => {
  console.error(`[scannertest] FEHLGESCHLAGEN: ${error.message}`);
  process.exit(1);
});
