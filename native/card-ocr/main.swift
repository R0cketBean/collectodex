// Kartenscanner (#168): liest Text aus einem Kartenbild mit Apple Vision
// (offline, auf dem Gerät) und gibt die Zeilen als JSON auf stdout aus.
//
// 1. Karte im Foto suchen (Rechteck im Seitenverhältnis einer Karte) und
//    perspektivisch entzerren. Mehrere Vorschläge, weil in einer Schale oder
//    Hülle leicht ein falsches Rechteck gefunden wird: Es gilt der erste, in
//    dem die Kartennummer lesbar ist, sonst das ganze Bild.
// 2. Durchgang „full“: ganze Karte (Name oben, Regeltexte).
// 3. Durchgang „bottom“: unterer Rand vergrößert, weil Set-Code und Nummer
//    sehr klein gedruckt sind – links (heute, z. B. „SVI DE 123/198“) und
//    rechts (WotC-Ära bis HeartGold/SoulSilver, z. B. „4/102“, #170).
//
// Aufruf: card-ocr <bildpfad> [<vorschau.jpg>]
// Mit zweitem Pfad wird die (entzerrte) Karte dort als kleines JPEG abgelegt.
// Dauerbetrieb: card-ocr --serve (Aufträge zeilenweise als JSON, siehe serve()).
// Ausgabe: {"width","height","cardDetected","turn"?,"lines":[{"text","confidence","pass","x","y","w","h"}]}
// „turn“: Vierteldrehungen im Uhrzeigersinn, mit denen das Bild aufrecht steht;
// fehlt, wenn die Fußzeile nicht lesbar und oben/unten damit unklar war.
// Koordinaten normiert auf 0…1 der (entzerrten) Karte, Ursprung oben links.

import CoreGraphics
import CoreImage
import Foundation
import ImageIO
import Vision

func fail(_ msg: String, _ code: Int32) -> Never {
  FileHandle.standardError.write((msg + "\n").data(using: .utf8)!)
  exit(code)
}

let ciContext = CIContext(options: nil)

/// Mögliche Karten im Foto, beste zuerst: erst die Dokumentsuche (trennt die
/// Karte auch in einer Schale vom Hintergrund), dann Rechtecke nach Größe.
func cardCandidates(_ image: CGImage) -> [VNRectangleObservation] {
  let handler = VNImageRequestHandler(cgImage: image, options: [:])
  let document = VNDetectDocumentSegmentationRequest()
  let rects = VNDetectRectanglesRequest()
  // Karten sind 63 × 88 mm (≈ 0,716); etwas Spielraum für Schräglage.
  rects.minimumAspectRatio = 0.6
  rects.maximumAspectRatio = 0.85
  rects.minimumSize = 0.2
  rects.minimumConfidence = 0.6
  rects.quadratureTolerance = 20
  rects.maximumObservations = 4
  try? handler.perform([document])
  try? handler.perform([rects])
  let w = CGFloat(image.width), h = CGFloat(image.height)
  let size = { (r: VNRectangleObservation) -> (CGFloat, CGFloat) in
    let side = { (a: CGPoint, b: CGPoint) in hypot((a.x - b.x) * w, (a.y - b.y) * h) }
    return (
      (side(r.topLeft, r.topRight) + side(r.bottomLeft, r.bottomRight)) / 2,
      (side(r.topLeft, r.bottomLeft) + side(r.topRight, r.bottomRight)) / 2
    )
  }
  // Die Dokumentsuche kennt kein Seitenverhältnis – hier nachprüfen.
  let documents = (document.results ?? []).filter { r in
    let (a, b) = size(r)
    let ratio = min(a, b) / max(a, b, 1)
    return r.confidence >= 0.6 && ratio >= 0.6 && ratio <= 0.85 && min(a, b) >= 0.2 * min(w, h)
  }
  let area = { (r: VNRectangleObservation) -> CGFloat in size(r).0 * size(r).1 }
  return documents + (rects.results ?? []).sorted { area($0) > area($1) }
}

/// Entzerrt das Viereck ins Hochformat, dazu die Vierteldrehungen, die dafür nötig waren.
func straightened(_ image: CGImage, _ rect: VNRectangleObservation) -> (image: CGImage, turns: Int)? {
  let w = CGFloat(image.width), h = CGFloat(image.height)
  let point = { (p: CGPoint) in CIVector(x: p.x * w, y: p.y * h) }
  let input = CIImage(cgImage: image)
  guard let filter = CIFilter(name: "CIPerspectiveCorrection") else { return nil }
  filter.setValue(input, forKey: kCIInputImageKey)
  filter.setValue(point(rect.topLeft), forKey: "inputTopLeft")
  filter.setValue(point(rect.topRight), forKey: "inputTopRight")
  filter.setValue(point(rect.bottomLeft), forKey: "inputBottomLeft")
  filter.setValue(point(rect.bottomRight), forKey: "inputBottomRight")
  guard var output = filter.outputImage else { return nil }
  var turns = 0
  // Querformat: Karte lag seitlich – ins Hochformat bringen. Ob sie dann auf
  // dem Kopf steht, klärt footerHeight().
  if output.extent.width > output.extent.height {
    output = output.oriented(.right)
    turns = 1
  }
  return ciContext.createCGImage(output, from: output.extent).map { ($0, turns) }
}

func rotated(_ image: CGImage, _ orientation: CGImagePropertyOrientation) -> CGImage? {
  if orientation == .up { return image }
  let ci = CIImage(cgImage: image).oriented(orientation)
  return ciContext.createCGImage(ci, from: ci.extent)
}

/// Sprachen der Texterkennung: Japanisch nur für japanische Karten – sonst
/// liest Vision lateinische Schrift schlechter.
func recognitionLanguages(_ lang: String?) -> [String] {
  lang == "ja" ? ["ja-JP", "en-US"] : ["de-DE", "en-US"]
}
var languages = recognitionLanguages(nil)

func recognize(_ image: CGImage) throws -> [VNRecognizedTextObservation] {
  let request = VNRecognizeTextRequest()
  request.recognitionLevel = .accurate
  request.recognitionLanguages = languages
  request.usesLanguageCorrection = false
  try VNImageRequestHandler(cgImage: image, options: [:]).perform([request])
  return request.results ?? []
}

func scaled(_ image: CGImage, crop: CGRect, factor: CGFloat) -> CGImage? {
  guard let part = image.cropping(to: crop) else { return nil }
  let w = Int(CGFloat(part.width) * factor), h = Int(CGFloat(part.height) * factor)
  guard let ctx = CGContext(
    data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0,
    space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue
  ) else { return nil }
  ctx.interpolationQuality = .high
  ctx.draw(part, in: CGRect(x: 0, y: 0, width: w, height: h))
  return ctx.makeImage()
}

func lines(_ obs: [VNRecognizedTextObservation], pass: String, frame: CGRect) -> [[String: Any]] {
  obs.compactMap { o in
    guard let top = o.topCandidates(1).first else { return nil }
    let b = o.boundingBox  // Vision: Ursprung unten links
    return [
      "text": top.string, "confidence": top.confidence, "pass": pass,
      "x": frame.minX + b.minX * frame.width,
      "y": frame.minY + (1 - b.maxY) * frame.height,
      "w": b.width * frame.width, "h": b.height * frame.height,
    ]
  }
}

/// Fußzeile der Karte: Nummer („150/132“), Illustrator, Copyright.
let footer = try! NSRegularExpression(pattern: "\\d{1,3}\\s*/\\s*\\d{2,3}|illus|©|pok[eé]mon/", options: [.caseInsensitive])

/// Höhe der Fußzeile im Bild (0 = unten, 1 = oben); nil, wenn keine lesbar ist.
/// Über 0,5 steht die Karte auf dem Kopf: Apples Texterkennung liest auch gedrehten
/// Text, liefert die Lage aber im Bild: Liegt die Fußzeile oben, ist es verkehrt.
func footerHeight(_ obs: [VNRecognizedTextObservation]) -> CGFloat? {
  let ys: [CGFloat] = obs.compactMap { o in
    guard let text = o.topCandidates(1).first?.string,
      footer.firstMatch(in: text, range: NSRange(text.startIndex..., in: text)) != nil
    else { return nil }
    return o.boundingBox.midY  // Vision: Ursprung unten links
  }
  return ys.isEmpty ? nil : ys.reduce(0, +) / CGFloat(ys.count)
}

/// Läuft der Text senkrecht? (Karte nicht gefunden, Bild um 90° gedreht.)
func isSideways(_ obs: [VNRecognizedTextObservation], width: Int, height: Int) -> Bool {
  let long = obs.filter { ($0.topCandidates(1).first?.string.count ?? 0) >= 6 }
  guard long.count >= 3 else { return false }
  let vertical = long.filter { $0.boundingBox.height * CGFloat(height) > $0.boundingBox.width * CGFloat(width) }
  return vertical.count * 2 > long.count
}

struct ScanError: Error, CustomStringConvertible {
  let description: String
  let code: Int32
}

/// Legt die Karte verkleinert (höchstens 700 px hoch) als JPEG ab.
func writePreview(_ image: CGImage, to path: String) {
  let factor = min(1, 700 / CGFloat(image.height))
  let input = CIImage(cgImage: image).transformed(by: CGAffineTransform(scaleX: factor, y: factor))
  try? ciContext.writeJPEGRepresentation(
    of: input, to: URL(fileURLWithPath: path), colorSpace: CGColorSpaceCreateDeviceRGB(),
    options: [kCGImageDestinationLossyCompressionQuality as CIImageRepresentationOption: 0.8])
}

struct Reading {
  let card: CGImage
  let isCard: Bool
  /// Vierteldrehungen bis zur aufrechten Karte; nil, wenn oben/unten unklar ist.
  let turn: Int?
  let hasNumber: Bool
  let lines: [[String: Any]]
}

let cardNumber = try! NSRegularExpression(pattern: "\\d{1,3}\\s*/\\s*\\d{2,3}")

/// Liest einen Ausschnitt. nil, wenn er keine Karte sein kann: Läuft der Text
/// darin senkrecht, war das Rechteck nur ein Teil der Karte.
func read(_ image: CGImage, turns start: Int, isCard: Bool) throws -> Reading? {
  var card = image
  var turns = start
  var uprightKnown = false
  // Das iPhone als Kamera dreht sein Bild je nach Haltung (flach gehalten
  // auch falsch herum). Erst die Lage klären, dann genau lesen.
  var full = try recognize(card)
  if isSideways(full, width: card.width, height: card.height) {
    if isCard { return nil }
    if let turned = rotated(card, .right) {
      card = turned
      turns += 1
      full = try recognize(card)
    }
  }
  if let height = footerHeight(full) {
    uprightKnown = true
    if height > 0.5, let turned = rotated(card, .down) {
      card = turned
      turns += 2
      full = try recognize(card)
    }
  }
  var out = lines(full, pass: "full", frame: CGRect(x: 0, y: 0, width: 1, height: 1))
  let W = CGFloat(card.width), H = CGFloat(card.height)
  let frames = [
    CGRect(x: 0, y: 0.88, width: 0.6, height: 0.12),
    CGRect(x: 0.6, y: 0.88, width: 0.4, height: 0.12),
  ]
  for frame in frames {
    let crop = CGRect(x: frame.minX * W, y: frame.minY * H, width: frame.width * W, height: frame.height * H)
    let factor = max(1, min(4, 2400 / crop.width))
    if let zoom = scaled(card, crop: crop, factor: factor) {
      out += lines(try recognize(zoom), pass: "bottom", frame: frame)
    }
  }
  let hasNumber = out.contains { line in
    guard let text = line["text"] as? String else { return false }
    return cardNumber.firstMatch(in: text, range: NSRange(text.startIndex..., in: text)) != nil
  }
  return Reading(card: card, isCard: isCard, turn: uprightKnown ? turns % 4 : nil, hasNumber: hasNumber, lines: out)
}

/// Liest eine Karte aus dem Bild unter `path`; legt mit `preview` die entzerrte Karte dort ab.
func scan(_ path: String, preview: String?) throws -> [String: Any] {
  let options = [kCGImageSourceShouldAllowFloat: false] as CFDictionary
  guard let src = CGImageSourceCreateWithURL(URL(fileURLWithPath: path) as CFURL, options),
    let raw = CGImageSourceCreateImageAtIndex(src, 0, nil)
  else { throw ScanError(description: "Bild nicht lesbar", code: 3) }

  // Fotos vom iPhone liegen oft gedreht vor (EXIF-Ausrichtung); erst aufrichten.
  var photo = raw
  if let props = CGImageSourceCopyPropertiesAtIndex(src, 0, nil) as? [CFString: Any],
    let value = props[kCGImagePropertyOrientation] as? UInt32,
    let orientation = CGImagePropertyOrientation(rawValue: value), orientation != .up,
    let upright = rotated(raw, orientation)
  {
    photo = upright
  }

  let best: Reading
  var firstCard: Reading?
  do {
    var hit: Reading?
    for rect in cardCandidates(photo) {
      guard let (card, turns) = straightened(photo, rect), let reading = try read(card, turns: turns, isCard: true)
      else { continue }
      if reading.hasNumber {
        hit = reading
        break
      }
      firstCard = firstCard ?? reading
    }
    if let hit {
      best = hit
    } else {
      // Ohne Nummer im Ausschnitt das ganze Bild lesen; hilft auch das nicht,
      // bleibt die gefundene Karte (für Name und Bildvergleich).
      let whole = try read(photo, turns: 0, isCard: false)!
      best = whole.hasNumber ? whole : (firstCard ?? whole)
    }
  } catch { throw ScanError(description: "Texterkennung fehlgeschlagen: \(error)", code: 4) }

  if let preview { writePreview(best.card, to: preview) }
  var result: [String: Any] = [
    "width": best.card.width, "height": best.card.height, "cardDetected": best.isCard, "lines": best.lines,
  ]
  if let turn = best.turn { result["turn"] = turn }
  return result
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
  if let ctx = CGContext(
    data: nil, width: 64, height: 64, bitsPerComponent: 8, bytesPerRow: 0,
    space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue),
    let blank = ctx.makeImage()
  {
    _ = try? recognize(blank)
  }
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
