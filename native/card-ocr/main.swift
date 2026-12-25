// Kartenscanner (#168), Mac-Programm: ruft den Erkennungskern
// (CardRecognition.swift) auf und gibt die Zeilen als JSON auf stdout aus.
//
// Aufruf: card-ocr <bildpfad> [<vorschau.jpg>]
// Mit zweitem Pfad wird die (entzerrte) Karte dort als kleines JPEG abgelegt.
// Dauerbetrieb: card-ocr --serve (Aufträge zeilenweise als JSON, siehe serve()).
// Ausgabe: siehe CardRecognition.swift.

import Foundation

func fail(_ msg: String, _ code: Int32) -> Never {
  FileHandle.standardError.write((msg + "\n").data(using: .utf8)!)
  exit(code)
}

func json(_ value: [String: Any]) -> Data {
  (try? JSONSerialization.data(withJSONObject: value, options: [.sortedKeys])) ?? Data("{}".utf8)
}

/// Dauerbetrieb: macOS übersetzt das Texterkennungsmodell bei jedem Kaltstart
/// neu für die Neural Engine (gemessen 50–70 s, der Zwischenspeicher hält nur
/// kurz). Ein laufender Prozess behält es geladen.
/// Erst eine kurze Erkennung zum Aufwärmen, dann {"ready":true}. Danach je
/// Zeile auf stdin ein Auftrag {"image","preview"?,"lang"?} und je Auftrag eine Zeile
/// Antwort: das Ergebnis oder {"error"}.
func serve() {
  setvbuf(stdout, nil, _IOLBF, 0)
  warmUpRecognition()
  let write = { (value: [String: Any]) in
    FileHandle.standardOutput.write(json(value) + Data("\n".utf8))
  }
  write(["ready": true])
  while let line = readLine() {
    guard let data = line.data(using: .utf8),
      let job = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
      let image = job["image"] as? String
    else {
      write(["error": "Ungültiger Auftrag"])
      continue
    }
    languages = recognitionLanguages(job["lang"] as? String)
    do {
      write(try autoreleasepool { try scan(image, preview: job["preview"] as? String) })
    } catch {
      write(["error": "\(error)"])
    }
  }
}

let args = CommandLine.arguments
if args.count == 2 && args[1] == "--serve" {
  serve()
  exit(0)
}
guard args.count >= 2 else { fail("Aufruf: card-ocr <bild> [<vorschau.jpg>] | card-ocr --serve", 2) }
do {
  FileHandle.standardOutput.write(json(try scan(args[1], preview: args.count >= 3 ? args[2] : nil)))
} catch let error as ScanError {
  fail(error.description, error.code)
} catch {
  fail("\(error)", 4)
}
