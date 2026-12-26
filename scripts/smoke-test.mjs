// Starttest der gepackten App (#135).
//
// Fängt Fehler ab, die nur in der gepackten App auftreten (fehlende Dateien
// im Paket, Pfade, Speicher, Preload): App starten, über die Oberfläche einen
// Eintrag anlegen, App beenden, neu starten, Eintrag ist noch da.
//
//   node scripts/smoke-test.mjs [Pfad zur gepackten App]
//
// Ohne Pfad wird die App unter dist/ gesucht. Die App läuft mit einem eigenen,
// leeren Datenordner (COLLECTODEX_USER_DATA) und wird über das DevTools-
// Protokoll gesteuert – ohne zusätzliche Pakete, nur mit Node ab Version 22.

import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, requireApp, waitFor, waitForApp } from './lib/packaged-app.mjs';

const ITEMS_KEY = 'pokemon_collection_items';
const log = (message) => console.log(`[starttest] ${message}`);

const storedNames = (app) =>
  app.evaluate(
    `window.electronAPI.storeGet(${JSON.stringify(ITEMS_KEY)}).then((items) => (items || []).map((i) => i.values && i.values.name))`
  );

// Füllt alle Pflichtfelder des Dialogs. React bemerkt die Eingabe nur, wenn der
// Wert über den ursprünglichen Setter gesetzt und ein Ereignis ausgelöst wird.
const fillAndSubmit = (name) => `(() => {
  const form = document.querySelector('form');
  const setValue = (element, value) => {
    const proto = element instanceof HTMLSelectElement ? HTMLSelectElement.prototype
      : element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(element, value);
    element.dispatchEvent(new Event(element instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
  };
  const nameField = form.querySelector('#name');
  if (!nameField) return 'Feld „name“ fehlt';
  setValue(nameField, ${JSON.stringify(name)});
  for (const field of form.querySelectorAll('[required]')) {
    if (field === nameField || field.value) continue;
    if (field instanceof HTMLSelectElement) {
      const option = [...field.options].find((o) => o.value);
      if (option) setValue(field, option.value);
    } else if (field.type === 'date') setValue(field, new Date().toISOString().slice(0, 10));
    else if (field.type === 'number') setValue(field, '1');
    else setValue(field, 'Starttest');
  }
  form.requestSubmit();
  return 'ok';
})()`;

const main = async () => {
  const executable = requireApp(process.argv[2]);
  const userData = mkdtempSync(join(tmpdir(), 'collectodex-starttest-'));
  const name = `Starttest ${Date.now()}`;
  log(`App: ${executable}`);
  log(`Datenordner: ${userData}`);

  let app;
  try {
    // 1. Start mit leerem Datenordner
    app = await launch(executable, userData);
    await waitForApp(app);
    log(`Start: Oberfläche steht, Version ${await app.evaluate('window.electronAPI.getAppVersion()')}`);

    // Kartenscanner: Auf Mac und Windows muss die Texterkennung im Paket liegen.
    if (process.platform !== 'linux') {
      if (!(await app.evaluate('window.electronAPI.isScannerAvailable()'))) {
        throw new Error('Die Texterkennung des Kartenscanners fehlt im Paket (npm run build:native bzw. build:win-ocr).');
      }
      // Ein leeres Bild lesen lassen: Fehlt ein Teil im Paket, scheitert schon der Start.
      const lines = await app.evaluate(`(() => {
        const canvas = Object.assign(document.createElement('canvas'), { width: 300, height: 420 });
        canvas.getContext('2d').fillRect(0, 0, 300, 420);
        return window.electronAPI.recognizeCard(canvas.toDataURL('image/jpeg'), 'de').then((r) => r.lines.length);
      })()`);
      if (typeof lines !== 'number') throw new Error('Die Texterkennung des Kartenscanners antwortet nicht richtig.');
      log('Kartenscanner: Texterkennung ist im Paket und läuft');
    }

    // 2. Eintrag über die Oberfläche anlegen
    const category = await waitFor('Kategorie in der Seitenleiste', () =>
      app.evaluate(`document.querySelector('a[href*="#/category/"]')?.getAttribute('href') ?? null`)
    );
    await app.evaluate(`window.location.hash = ${JSON.stringify(category.replace(/^.*#/, '#'))}`);
    await waitFor('Knopf „Hinzufügen“', () =>
      app.evaluate(`(() => {
        const button = [...document.querySelectorAll('button')].find((b) => b.innerText.trim() === 'Hinzufügen');
        if (!button) return false;
        button.click();
        return true;
      })()`)
    );
    await waitFor('Dialog zum Anlegen', () => app.evaluate(`!!document.querySelector('form #name')`));
    const filled = await app.evaluate(fillAndSubmit(name));
    if (filled !== 'ok') throw new Error(`Dialog ließ sich nicht ausfüllen: ${filled}`);

    // 3. Gespeichert?
    await waitFor('Eintrag im Speicher', async () => (await storedNames(app)).includes(name));
    log(`Anlegen: „${name}“ gespeichert`);

    // 4. Neu starten
    await app.close();
    app = await launch(executable, userData);
    await waitForApp(app);

    // 5. Eintrag ist noch da – im Speicher und in der Liste
    if (!(await storedNames(app)).includes(name)) throw new Error('Nach dem Neustart fehlt der Eintrag im Speicher.');
    await app.evaluate(`window.location.hash = ${JSON.stringify(category.replace(/^.*#/, '#'))}`);
    await waitFor('Eintrag in der Liste nach Neustart', () =>
      app.evaluate(`document.getElementById('root').innerText.includes(${JSON.stringify(name)})`)
    );
    log('Neustart: Eintrag ist noch da');
    await app.close();
    app = null;

    // 6. Das Fenster darf dabei keinen Fehler protokolliert haben (#136).
    const logFile = join(userData, 'logs', 'collectodex.log');
    const windowErrors = existsSync(logFile)
      ? readFileSync(logFile, 'utf8').split('\n').filter((line) => line.includes('[fenster] ERROR'))
      : [];
    if (windowErrors.length > 0) {
      throw new Error(`Das Fenster hat Fehler protokolliert:\n${windowErrors.slice(0, 10).join('\n')}`);
    }
    log('Fehlerprotokoll: keine Fehler aus dem Fenster');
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
  console.error(`[starttest] FEHLGESCHLAGEN: ${error.message}`);
  process.exit(1);
});
