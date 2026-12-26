// Stellt die Texterkennung des Kartenscanners für Windows (x64) zusammen:
// Pakete aus native/win-ocr, die Modelle von PaddleOCR und die Lizenzen landen
// in native/bin/win-ocr; electron-builder legt den Ordner unter Resources ab.
// (node_modules steht in package.json als eigener Eintrag: electron-builder lässt
// Unterordner mit diesem Namen sonst stillschweigend weg.)
//
//   node scripts/build-win-ocr.mjs
//
// Läuft auf jedem System, das Ergebnis ist immer für Windows. Die Modelle sind
// auf einen festen Stand und eine Prüfsumme festgelegt: Es kommt nur ins Paket,
// was hier steht.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = join(root, 'native', 'win-ocr');
const models = join(source, 'models');
const out = join(root, 'native', 'bin', 'win-ocr');

const DET = 'https://huggingface.co/PaddlePaddle/PP-OCRv6_small_det_onnx/resolve/28fe5895c24fd108c19eb3e8479f4ab385fbfc62';
const REC = 'https://huggingface.co/PaddlePaddle/PP-OCRv6_small_rec_onnx/resolve/b8f84f0b80c529de40b4fbb3544b84fa7233a513';
const DOWNLOADS = [
  ['det.onnx', `${DET}/inference.onnx`, 'd73e0058b7a8086bbd57f3d10b8bcd4ff95363f67e06e2762b5e814fe9c9410e'],
  ['det.yml', `${DET}/inference.yml`, '193f435274bf9f0b5f71a929bbfbcf148282df7e633b34e7c373e8f44741b516'],
  ['rec.onnx', `${REC}/inference.onnx`, '5435fd747c9e0efe15a96d0b378d5bd157e9492ed8fd80edf08f30d02fa24634'],
  ['rec.yml', `${REC}/inference.yml`, 'ab078671bb49f06228eadccd34f1bb501e157f7a047095ffb943ba81512c77d1'],
];

const sha256 = (data) => createHash('sha256').update(data).digest('hex');

const download = async (url) => {
  let lastError;
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return Buffer.from(await response.arrayBuffer());
    } catch (error) {
      lastError = error;
      await new Promise((done) => setTimeout(done, attempt * 2000));
    }
  }
  throw new Error(`${url}: ${lastError.message}`);
};

mkdirSync(models, { recursive: true });
await Promise.all(
  DOWNLOADS.map(async ([name, url, hash]) => {
    const file = join(models, name);
    if (existsSync(file) && sha256(readFileSync(file)) === hash) return;
    const data = await download(url);
    if (sha256(data) !== hash) throw new Error(`Prüfsumme von ${name} stimmt nicht.`);
    writeFileSync(file, data);
  })
);

// Ohne Installationsskripte: onnxruntime-node lädt sonst unter Linux die
// GPU-Fassung nach, die hier niemand braucht.
execFileSync('npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund'], {
  cwd: source,
  stdio: 'inherit',
  shell: process.platform === 'win32',
});

// Einstellungen und Zeichenliste der Modelle als JSON, damit die App keinen YAML-Leser braucht.
const yaml = createRequire(join(source, 'main.js'))('js-yaml');
const settings = (name) => yaml.load(readFileSync(join(models, name), 'utf8')).PostProcess;
const det = settings('det.yml');
const config = {
  threshold: det.thresh,
  boxThreshold: det.box_thresh,
  unclipRatio: det.unclip_ratio,
  characters: settings('rec.yml').character_dict.map(String),
};
if (!(config.threshold > 0 && config.boxThreshold > 0 && config.unclipRatio > 0 && config.characters.length > 1000)) {
  throw new Error('Einstellungen der Modelle unvollständig.');
}
writeFileSync(join(models, 'config.json'), JSON.stringify(config));

rmSync(out, { recursive: true, force: true });
const copy = (from, to = from) => {
  mkdirSync(dirname(join(out, to)), { recursive: true });
  cpSync(join(source, from), join(out, to), { recursive: true });
};
for (const file of ['main.js', 'opencv.js', 'recognizer.js', 'scan.js', 'package.json', 'THIRD-PARTY-NOTICES.txt']) copy(file);
for (const file of ['det.onnx', 'rec.onnx', 'config.json']) copy(join('models', file));

const jsFiles = (dir) => readdirSync(join(source, dir)).filter((file) => file.endsWith('.js')).map((file) => join(dir, file));
const opencv = join('node_modules', '@techstark', 'opencv-js');
const ort = join('node_modules', 'onnxruntime-node');
const common = join('node_modules', 'onnxruntime-common');
// Ohne DirectML.dll und dxcompiler.dll (37 MB): Die sind nur für die Grafikkarte da.
const binaries = join(ort, 'bin', 'napi-v6', 'win32', 'x64');
for (const file of [
  join(opencv, 'package.json'),
  join(opencv, 'dist', 'opencv.js'),
  join(ort, 'package.json'),
  ...jsFiles(join(ort, 'dist')),
  join(binaries, 'onnxruntime.dll'),
  join(binaries, 'onnxruntime_binding.node'),
  join(common, 'package.json'),
  join(common, 'dist', 'cjs', 'package.json'),
  ...jsFiles(join(common, 'dist', 'cjs')),
]) {
  copy(file);
}
copy(join(opencv, 'LICENSE'), 'LICENSE-APACHE-2.0.txt');

const size = (path) =>
  statSync(path).isDirectory() ? readdirSync(path).reduce((sum, name) => sum + size(join(path, name)), 0) : statSync(path).size;
console.log(`win-ocr gebaut: ${out} (${Math.round(size(out) / 1e6)} MB)`);
