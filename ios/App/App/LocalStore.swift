import Foundation
import WebKit

// Ablage der iPhone-App: Daten und Bilder liegen als Dateien im App-Ordner
// (Application Support), nicht im Browserspeicher – den darf iOS leeren.
// Aufbau und Bildverweise wie in public/imageStore.js der Desktop-App.

struct StoreError: LocalizedError {
  let errorDescription: String?
  init(_ message: String) { errorDescription = message }
}

final class LocalStore {
  static let shared = LocalStore()
  static let imageScheme = "cdx-image"
  private static let refPrefix = "cdx-image://local/"

  let dataDir: URL
  private let imageDir: URL

  init() {
    let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
      .appendingPathComponent("collectodex", isDirectory: true)
    dataDir = base.appendingPathComponent("data", isDirectory: true)
    imageDir = base.appendingPathComponent("images", isDirectory: true)
  }

  // MARK: Daten – je Schlüssel eine JSON-Datei

  private func file(forKey key: String) throws -> URL {
    // Nur Namen, nie Pfade aus der Oberfläche übernehmen.
    guard key.range(of: "^[a-z_]{1,64}$", options: .regularExpression) != nil else {
      throw StoreError("Unbekannter Schlüssel: \(key)")
    }
    return dataDir.appendingPathComponent("\(key).json")
  }

  /// nil, wenn noch nichts gespeichert ist; wirft, wenn die Datei da, aber nicht lesbar ist.
  func read(_ key: String) throws -> String? {
    let url = try file(forKey: key)
    guard FileManager.default.fileExists(atPath: url.path) else { return nil }
    return try String(contentsOf: url, encoding: .utf8)
  }

  func write(_ key: String, json: String) throws {
    let url = try file(forKey: key)
    try FileManager.default.createDirectory(at: dataDir, withIntermediateDirectories: true)
    // atomic: erst daneben schreiben, dann tauschen – nie halbe Dateien.
    try Data(json.utf8).write(to: url, options: .atomic)
  }

  // MARK: Bilder

  /// Zerlegt eine Base64-Data-URL eines Bildes; nil bei allem anderen.
  static func decode(_ dataUrl: String) -> (ext: String, data: Data)? {
    guard dataUrl.hasPrefix("data:image/"), let comma = dataUrl.firstIndex(of: ","),
      dataUrl[..<comma].hasSuffix(";base64"),
      let data = Data(base64Encoded: String(dataUrl[dataUrl.index(after: comma)...])), !data.isEmpty
    else { return nil }
    let mime = dataUrl[..<comma].dropFirst("data:".count).dropLast(";base64".count).lowercased()
    return (extensions[mime] ?? "img", data)
  }

  private static let extensions = [
    "image/webp": "webp", "image/jpeg": "jpg", "image/jpg": "jpg", "image/png": "png", "image/gif": "gif",
    "image/avif": "avif", "image/bmp": "bmp", "image/heic": "heic", "image/heif": "heic",
  ]

  /// Dateiname zu einem Verweis; nil, wenn der Verweis ungültig ist.
  static func imageName(_ ref: String) -> String? {
    guard ref.hasPrefix(refPrefix) else { return nil }
    let name = String(ref.dropFirst(refPrefix.count).prefix { $0 != "?" && $0 != "#" })
    return name.range(of: "^[A-Za-z0-9_-]+\\.[a-z0-9]{2,5}$", options: .regularExpression) == nil ? nil : name
  }

  /// Datei zu einem Verweis; nil, wenn der Verweis ungültig ist oder die Datei fehlt.
  func imageFile(_ ref: String) -> URL? {
    guard let name = Self.imageName(ref) else { return nil }
    let url = imageDir.appendingPathComponent(name)
    return FileManager.default.fileExists(atPath: url.path) ? url : nil
  }

  /// Übernimmt ein Bild von einem anderen Gerät unter seinem Namen.
  func adoptImage(_ name: String, data: Data) throws {
    try FileManager.default.createDirectory(at: imageDir, withIntermediateDirectories: true)
    try data.write(to: imageDir.appendingPathComponent(name), options: .atomic)
  }

  func saveImage(_ dataUrl: String) throws -> String? {
    guard let image = Self.decode(dataUrl) else { return nil }
    let name = "\(UUID().uuidString.lowercased()).\(image.ext)"
    try FileManager.default.createDirectory(at: imageDir, withIntermediateDirectories: true)
    try image.data.write(to: imageDir.appendingPathComponent(name), options: .atomic)
    return Self.refPrefix + name
  }

  /// Vorschaubild `<name>_thumb.webp`. Der Name ist fest, der Inhalt hier meist
  /// JPEG: Apples Web-Ansicht kann kein WebP erzeugen (Typ siehe `mimeType`).
  func saveThumbnail(for ref: String, dataUrl: String) throws -> String? {
    guard let original = imageFile(ref), let image = Self.decode(dataUrl) else { return nil }
    let base = original.deletingPathExtension().lastPathComponent
    guard !base.hasSuffix("_thumb") else { return nil }
    let name = "\(base)_thumb.webp"
    try image.data.write(to: imageDir.appendingPathComponent(name), options: .atomic)
    return Self.refPrefix + name
  }

  func readImage(_ ref: String) throws -> String? {
    guard let file = imageFile(ref) else { return nil }
    let data = try Data(contentsOf: file)
    return "data:\(Self.mimeType(data));base64,\(data.base64EncodedString())"
  }

  /// Bildtyp am Inhalt erkennen, nicht an der Endung.
  static func mimeType(_ data: Data) -> String {
    let head = [UInt8](data.prefix(12))
    let ascii = { (range: Range<Int>) in
      head.count >= range.upperBound ? String(decoding: head[range], as: UTF8.self) : ""
    }
    if head.starts(with: [0xFF, 0xD8]) { return "image/jpeg" }
    if head.starts(with: [0x89, 0x50, 0x4E, 0x47]) { return "image/png" }
    if ascii(0..<4) == "RIFF", ascii(8..<12) == "WEBP" { return "image/webp" }
    if ascii(0..<3) == "GIF" { return "image/gif" }
    if ascii(0..<2) == "BM" { return "image/bmp" }
    if ascii(4..<8) == "ftyp" { return ascii(8..<12) == "avif" ? "image/avif" : "image/heic" }
    return "application/octet-stream"
  }
}

/// Liefert `cdx-image://local/<datei>` an die Oberfläche, damit Bildverweise
/// wie in der Desktop-App direkt als Bildadresse funktionieren.
final class ImageSchemeHandler: NSObject, WKURLSchemeHandler {
  private let queue = DispatchQueue(label: "collectodex.images", qos: .userInitiated, attributes: .concurrent)
  /// Laufende Anfragen; nur auf dem Hauptthread benutzen. Eine beendete Anfrage
  /// noch zu beantworten, würde die App abstürzen lassen.
  private var active = Set<ObjectIdentifier>()

  func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
    let id = ObjectIdentifier(task)
    active.insert(id)
    let url = task.request.url
    queue.async {
      let data = url.flatMap { LocalStore.shared.imageFile($0.absoluteString) }.flatMap { try? Data(contentsOf: $0) }
      DispatchQueue.main.async {
        guard self.active.remove(id) != nil else { return }
        guard let url, let data,
          let response = HTTPURLResponse(
            url: url, statusCode: 200, httpVersion: "HTTP/1.1",
            headerFields: [
              "Content-Type": LocalStore.mimeType(data), "Content-Length": String(data.count),
              "Access-Control-Allow-Origin": "*",
            ])
        else {
          task.didFailWithError(URLError(.fileDoesNotExist))
          return
        }
        task.didReceive(response)
        task.didReceive(data)
        task.didFinish()
      }
    }
  }

  func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {
    active.remove(ObjectIdentifier(task))
  }
}
