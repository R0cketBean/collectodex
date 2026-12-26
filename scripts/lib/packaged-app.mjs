// Gepackte App starten und über das DevTools-Protokoll steuern (für
// smoke-test.mjs und scan-test.mjs) – ohne zusätzliche Pakete.

import { spawn } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { createServer } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const STEP_TIMEOUT_MS = 30_000;

export const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/** Sucht die gepackte App unter dist/, je nach Betriebssystem. */
const findApp = () => {
  const dist = join(repoRoot, 'dist');
  const dirs = existsSync(dist) ? readdirSync(dist) : [];
  const candidates =
    process.platform === 'darwin'
      ? dirs.filter((d) => d.startsWith('mac')).map((d) => join(dist, d, 'CollectODex.app', 'Contents', 'MacOS', 'CollectODex'))
      : process.platform === 'win32'
        ? [join(dist, 'win-unpacked', 'CollectODex.exe')]
        : [join(dist, 'linux-unpacked', 'collectodex'), join(dist, 'linux-unpacked', 'CollectODex')];
  return candidates.find((file) => existsSync(file)) ?? null;
};

/** Macht aus „…/CollectODex.app“ den Pfad zum Programm darin. */
const resolveExecutable = (given) => {
  const target = resolve(given);
  return target.endsWith('.app') ? join(target, 'Contents', 'MacOS', 'CollectODex') : target;
};

const freePort = () =>
  new Promise((done, fail) => {
    const server = createServer();
    server.on('error', fail);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => done(port));
    });
  });

export const waitFor = async (what, check, timeoutMs = STEP_TIMEOUT_MS) => {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
    try {
      const value = await check();
      if (value) return value;
    } catch (error) {
      lastError = error;
    }
    await sleep(250);
  }
  throw new Error(`Zeit abgelaufen: ${what}${lastError ? ` (${lastError.message})` : ''}`);
};

/** Startet die App und verbindet sich mit ihrem Fenster. */
export const launch = async (executable, userData, extraArgs = []) => {
  const port = await freePort();
  const args = [`--remote-debugging-port=${port}`, ...extraArgs];
  // Auf den Linux-Runnern der CI fehlt die Voraussetzung für Chromiums Sandbox.
  if (process.platform === 'linux') args.push('--no-sandbox');
  const output = [];
  const child = spawn(executable, args, {
    env: { ...process.env, COLLECTODEX_USER_DATA: userData },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', (chunk) => output.push(chunk.toString()));
  child.stderr.on('data', (chunk) => output.push(chunk.toString()));
  const exited = new Promise((done) => child.on('exit', (code, signal) => done({ code, signal })));
  let gone = null;
  exited.then((result) => {
    gone = result;
  });

  const target = await waitFor('Fenster der App', async () => {
    if (gone) throw new Error(`App hat sich beendet (Code ${gone.code}, Signal ${gone.signal})`);
    const response = await fetch(`http://127.0.0.1:${port}/json/list`);
    const targets = await response.json();
    return targets.find((t) => t.type === 'page' && /^file:.*index\.html/.test(t.url));
  }).catch((error) => {
    child.kill();
    throw new Error(`${error.message}\n--- Ausgabe der App ---\n${output.join('').slice(-4000)}`);
  });

  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((done, fail) => {
    socket.addEventListener('open', done, { once: true });
    socket.addEventListener('error', () => fail(new Error('Verbindung zum Fenster fehlgeschlagen')), { once: true });
  });
  let nextId = 1;
  const pending = new Map();
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    const waiter = pending.get(message.id);
    if (!waiter) return;
    pending.delete(message.id);
    if (message.error) waiter.fail(new Error(message.error.message));
    else waiter.done(message.result);
  });
  const send = (method, params = {}) =>
    new Promise((done, fail) => {
      const id = nextId++;
      pending.set(id, { done, fail });
      socket.send(JSON.stringify({ id, method, params }));
    });

  /** Führt einen Ausdruck im Fenster aus und liefert seinen Wert. */
  const evaluate = async (expression) => {
    const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) {
      const detail = result.exceptionDetails.exception?.description ?? result.exceptionDetails.text;
      throw new Error(`Fehler im Fenster: ${detail}`);
    }
    return result.result.value;
  };

  const close = async () => {
    socket.close();
    child.kill();
    const timeout = sleep(10_000).then(() => 'timeout');
    if ((await Promise.race([exited, timeout])) === 'timeout') {
      child.kill('SIGKILL');
      await exited;
    }
  };

  return { evaluate, close, output };
};

/** Wartet, bis die Oberfläche steht, und prüft Preload und Speicher. */
export const waitForApp = async (app) => {
  await waitFor('Oberfläche geladen', () =>
    app.evaluate(`document.getElementById('root')?.innerText.includes('Dashboard') === true`)
  );
  const api = await app.evaluate(`typeof window.electronAPI?.storeGet`);
  if (api !== 'function') throw new Error('Preload fehlt: window.electronAPI.storeGet ist nicht da.');
};

/** Pfad zur gepackten App: der angegebene oder der unter dist/. */
export const requireApp = (given) => {
  const executable = given ? resolveExecutable(given) : findApp();
  if (!executable || !existsSync(executable)) {
    throw new Error(
      `Gepackte App nicht gefunden${executable ? `: ${executable}` : ' unter dist/'}. Erst paketieren (electron-builder --dir) oder den Pfad angeben.`
    );
  }
  return executable;
};
