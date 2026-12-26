// Kartenscanner unter Windows: das Gegenstück zum Mac-Programm card-ocr
// (native/card-ocr/main.swift), mit demselben Ablauf im Dauerbetrieb.
//
// Läuft in einem eigenen Prozess (Electron als Node), damit das Fenster beim
// Lesen flüssig bleibt. Aufruf: main.js --serve
// Erst {"ready":true}, dann je Zeile auf stdin ein Auftrag
//   {"image","width","height","preview"?}
// und je Auftrag eine Zeile Antwort: das Ergebnis (Form wie beim Mac) oder
// {"error"}. Bilder liegen als rohe BGRA-Pixel in den Dateien – das Lesen von
// JPEG und PNG übernimmt Electron (public/cardOcr.js).

const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { loadOpenCv, describeError } = require('./opencv');
const { createRecognizer } = require('./recognizer');
const { scan } = require('./scan');

const write = (value) => process.stdout.write(`${JSON.stringify(value)}\n`);

const fail = (error) => {
  process.stderr.write(`${String(error?.message ?? error).slice(0, 500)}\n`);
  process.exit(1);
};

async function serve() {
  const { cv } = await loadOpenCv();
  // OpenCV hängt beim Laden eigene Fehlerfänger ein, die im Fehlerfall sein
  // ganzes Skript ausgeben; durch eine kurze Meldung ersetzen.
  for (const event of ['uncaughtException', 'unhandledRejection']) {
    process.removeAllListeners(event);
    process.on(event, fail);
  }
  const recognizer = await createRecognizer(cv, path.join(__dirname, 'models'));
  // Aufwärmen: Der erste Durchlauf legt Speicher an und ist deutlich langsamer.
  await scan(cv, recognizer, { data: new Uint8Array(320 * 448 * 4).fill(255), width: 320, height: 448 });
  write({ ready: true });

  for await (const line of readline.createInterface({ input: process.stdin })) {
    let job;
    try {
      job = JSON.parse(line);
    } catch {
      job = null;
    }
    if (typeof job?.image !== 'string') {
      write({ error: 'Ungültiger Auftrag' });
      continue;
    }
    let data;
    try {
      data = fs.readFileSync(job.image);
    } catch {
      data = null;
    }
    const { width, height } = job;
    if (!data || !(width > 0) || !(height > 0) || data.length !== width * height * 4) {
      write({ error: 'Bild nicht lesbar' });
      continue;
    }
    try {
      const { result, preview } = await scan(cv, recognizer, { data, width, height });
      if (typeof job.preview === 'string') fs.writeFileSync(job.preview, preview.data);
      write({ ...result, previewWidth: preview.width, previewHeight: preview.height });
    } catch (error) {
      // Mit diesem Anfang startet cardOcr.js das Programm frisch und liest noch einmal.
      write({ error: `Texterkennung fehlgeschlagen: ${describeError(cv, error)}` });
    }
  }
}

if (process.argv.includes('--serve')) {
  // stdin zu Ende heißt: Die App ist weg, dann endet auch dieses Programm.
  serve().then(() => process.exit(0), fail);
} else {
  process.stderr.write('Aufruf: main.js --serve\n');
  process.exit(2);
}
