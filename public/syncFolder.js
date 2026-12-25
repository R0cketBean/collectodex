// Gemeinsamer Ordner für den Abgleich mit anderen Geräten (Mac/PC-Seite).
// Gegenstück am iPhone: ios/App/App/SyncFolder.swift.
//
// Aufbau: je Gerät eine Datei `geraet-<kennung>.json`, die nur dieses Gerät
// schreibt, und daneben `bilder/` mit einzelnen Bilddateien. Bildnamen sind
// einmalig und ihr Inhalt ändert sich nie – es reicht also, Fehlendes zu
// kopieren. Gelöscht wird im Ordner nichts.
//
// Enthält nichts Electron-Spezifisches, damit es sich ohne App testen lässt.

const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { refToFileName } = require('./imageStore');

const FOLDER_NAME = 'CollectODex-Abgleich';
const IMAGES = 'bilder';
const SAFE_NAME = /^geraet-[A-Za-z0-9-]{1,64}\.json$/;
/** So lange darf iCloud eine Datei nachladen, bevor es beim nächsten Mal weitergeht. */
const READ_TIMEOUT_MS = 30_000;

/**
 * Der eigentliche Ordner zur Auswahl des Nutzers: immer derselbe Unterordner,
 * damit es egal ist, ob jemand ihn selbst oder den Ordner darüber wählt.
 */
const syncRoot = (chosen) => (path.basename(chosen) === FOLDER_NAME ? chosen : path.join(chosen, FOLDER_NAME));

/** Lesbarer Ort des Ordners; der echte Pfad von iCloud Drive ist lang und technisch. */
const displayName = (root, home) => {
  const icloud = path.join(home, 'Library', 'Mobile Documents', 'com~apple~CloudDocs');
  if (root === icloud || root.startsWith(icloud + path.sep)) {
    return ['iCloud Drive', ...path.relative(icloud, root).split(path.sep)].filter(Boolean).join(' / ');
  }
  return root;
};

const checkName = (name) => {
  if (typeof name !== 'string' || !SAFE_NAME.test(name)) throw new Error('Unzulässiger Dateiname.');
  return name;
};

const inTime = (promise, ms) => {
  let timer;
  const late = new Promise((resolve) => {
    timer = setTimeout(() => resolve(null), ms);
  });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
};

// Ältere macOS-Versionen zeigen noch nicht geladene iCloud-Dateien als
// `.<name>.icloud`; neuere laden sie beim Lesen von selbst nach.
const placeholderOf = (name) => `.${name}.icloud`;
const realName = (entry) => /^\.(.+)\.icloud$/.exec(entry)?.[1] ?? entry;

const requestDownload = (file) => {
  if (process.platform === 'darwin') execFile('/usr/bin/brctl', ['download', file], () => undefined);
};

const namesIn = async (dir) => {
  try {
    return new Set((await fs.promises.readdir(dir)).map(realName));
  } catch (error) {
    if (error.code === 'ENOENT') return new Set();
    throw error;
  }
};

const exists = (file) => fs.promises.access(file).then(() => true, () => false);

/** Erst daneben schreiben, dann umbenennen: Andere Geräte sehen nie halbe Dateien. */
const writeAtomic = async (target, write) => {
  const temp = path.join(path.dirname(target), `.${path.basename(target)}.${process.pid}.tmp`);
  try {
    await write(temp);
    await fs.promises.rename(temp, target);
  } catch (error) {
    await fs.promises.rm(temp, { force: true }).catch(() => undefined);
    throw error;
  }
};

const prepare = (root) => fs.promises.mkdir(path.join(root, IMAGES), { recursive: true });

/** Dateien aller Geräte mit Änderungszeit. Fehlt der Ordner, ist das ein Fehler. */
const listFiles = async (root) => {
  const files = [];
  for (const entry of await fs.promises.readdir(root)) {
    const name = realName(entry);
    if (!SAFE_NAME.test(name)) continue;
    const { mtimeMs } = await fs.promises.stat(path.join(root, entry));
    files.push({ name, modified: Math.round(mtimeMs) });
  }
  return files;
};

/** Inhalt einer Gerätedatei; null, wenn sie fehlt oder noch nachgeladen wird. */
const readFile = async (root, name, timeoutMs = READ_TIMEOUT_MS) => {
  const file = path.join(root, checkName(name));
  if (await exists(file)) return inTime(fs.promises.readFile(file, 'utf8'), timeoutMs);
  const placeholder = path.join(root, placeholderOf(name));
  if (await exists(placeholder)) requestDownload(placeholder);
  return null;
};

const writeFile = async (root, name, json) => {
  if (typeof json !== 'string') throw new Error('Kein Inhalt.');
  const target = path.join(root, checkName(name));
  await fs.promises.access(root);
  await writeAtomic(target, (temp) => fs.promises.writeFile(temp, json, 'utf8'));
};

const fileNames = (refs) => [...new Set((Array.isArray(refs) ? refs : []).map(refToFileName).filter(Boolean))];

/** Legt eigene Bilder in den Ordner, die dort noch fehlen. */
const pushImages = async (root, imagesDir, refs) => {
  const dir = path.join(root, IMAGES);
  await fs.promises.access(root);
  await fs.promises.mkdir(dir, { recursive: true });
  const [there, here] = [await namesIn(dir), await namesIn(imagesDir)];
  const result = { copied: 0, failed: 0 };
  for (const name of fileNames(refs)) {
    if (there.has(name) || !here.has(name)) continue;
    try {
      await writeAtomic(path.join(dir, name), (temp) => fs.promises.copyFile(path.join(imagesDir, name), temp));
      result.copied += 1;
    } catch {
      result.failed += 1;
    }
  }
  return result;
};

/**
 * Holt Bilder aus dem Ordner, die hier fehlen. `missing` nennt die Verweise,
 * zu denen es hier danach immer noch keine Datei gibt.
 */
const pullImages = async (root, imagesDir, refs, timeoutMs = READ_TIMEOUT_MS) => {
  const dir = path.join(root, IMAGES);
  await fs.promises.mkdir(imagesDir, { recursive: true });
  const here = await namesIn(imagesDir);
  const result = { copied: 0, missing: [] };
  for (const ref of Array.isArray(refs) ? refs : []) {
    const name = refToFileName(ref);
    if (!name || here.has(name)) continue;
    const source = path.join(dir, name);
    let data = null;
    try {
      if (await exists(source)) data = await inTime(fs.promises.readFile(source), timeoutMs);
      else if (await exists(path.join(dir, placeholderOf(name)))) requestDownload(path.join(dir, placeholderOf(name)));
      if (data?.length) {
        await writeAtomic(path.join(imagesDir, name), (temp) => fs.promises.writeFile(temp, data));
        here.add(name);
        result.copied += 1;
        continue;
      }
    } catch {
      // Zählt unten als fehlend; der nächste Abgleich versucht es erneut.
    }
    result.missing.push(ref);
  }
  return result;
};

module.exports = { FOLDER_NAME, syncRoot, displayName, prepare, listFiles, readFile, writeFile, pushImages, pullImages };
