import Capacitor
import UIKit

// Brücke zwischen Oberfläche und iPhone: Speicher, Bilder, Links und
// Texterkennung. Gegenstück in src/mobile/nativeApi.ts.

@objc(NativePlugin)
final class NativePlugin: CAPPlugin, CAPBridgedPlugin {
  let identifier = "NativePlugin"
  let jsName = "CollectODexNative"
  let pluginMethods: [CAPPluginMethod] = [
    CAPPluginMethod(#selector(storeGet)),
    CAPPluginMethod(#selector(storeSet)),
    CAPPluginMethod(#selector(saveImage)),
    CAPPluginMethod(#selector(readImage)),
    CAPPluginMethod(#selector(saveThumbnail)),
    CAPPluginMethod(#selector(openURL)),
    CAPPluginMethod(#selector(warmUpScanner)),
    CAPPluginMethod(#selector(recognizeCard)),
  ]

  // Nacheinander, damit Schreiben und Lesen eines Schlüssels sich nicht überholen.
  private let storeQueue = DispatchQueue(label: "collectodex.store", qos: .userInitiated)
  // Eigene Schlange: Eine Erkennung soll das Speichern nicht aufhalten.
  private let scanQueue = DispatchQueue(label: "collectodex.scan", qos: .userInitiated)

  /// Führt `work` auf der Schlange aus; ein Fehler geht an die Oberfläche.
  private func run(_ queue: DispatchQueue, _ call: CAPPluginCall, _ work: @escaping () throws -> [String: Any]) {
    queue.async {
      do {
        let result = try autoreleasepool { try work() }
        call.resolve(result)
      } catch let error as ScanError {
        call.reject(error.description)
      } catch {
        call.reject(error.localizedDescription)
      }
    }
  }

  private func text(_ call: CAPPluginCall, _ key: String) throws -> String {
    guard let value = call.getString(key) else { throw StoreError("Angabe fehlt: \(key)") }
    return value
  }

  @objc func storeGet(_ call: CAPPluginCall) {
    run(storeQueue, call) { ["json": try LocalStore.shared.read(self.text(call, "key")) ?? NSNull()] }
  }

  @objc func storeSet(_ call: CAPPluginCall) {
    run(storeQueue, call) {
      try LocalStore.shared.write(self.text(call, "key"), json: self.text(call, "json"))
      return [:]
    }
  }

  @objc func saveImage(_ call: CAPPluginCall) {
    run(storeQueue, call) { ["ref": try LocalStore.shared.saveImage(self.text(call, "dataUrl")) ?? NSNull()] }
  }

  @objc func readImage(_ call: CAPPluginCall) {
    run(storeQueue, call) { ["dataUrl": try LocalStore.shared.readImage(self.text(call, "ref")) ?? NSNull()] }
  }

  @objc func saveThumbnail(_ call: CAPPluginCall) {
    run(storeQueue, call) {
      let ref = try LocalStore.shared.saveThumbnail(for: self.text(call, "ref"), dataUrl: self.text(call, "dataUrl"))
      return ["ref": ref ?? NSNull()]
    }
  }

  @objc func openURL(_ call: CAPPluginCall) {
    // Nur https – nie andere Apps oder Schemata aus der Oberfläche öffnen.
    guard let url = call.getString("url").flatMap(URL.init(string:)), url.scheme?.lowercased() == "https" else {
      call.resolve(["opened": false])
      return
    }
    DispatchQueue.main.async {
      UIApplication.shared.open(url) { call.resolve(["opened": $0]) }
    }
  }

  @objc func warmUpScanner(_ call: CAPPluginCall) {
    run(scanQueue, call) {
      warmUpRecognition()
      return [:]
    }
  }

  @objc func recognizeCard(_ call: CAPPluginCall) {
    run(scanQueue, call) {
      guard let image = LocalStore.decode(try self.text(call, "dataUrl")) else {
        throw StoreError("Kein unterstütztes Bildformat.")
      }
      // Wie am Mac: kurz als Datei ablegen, lesen, sofort wieder löschen.
      let dir = FileManager.default.temporaryDirectory.appendingPathComponent("scan-\(UUID().uuidString)")
      try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
      defer { try? FileManager.default.removeItem(at: dir) }
      let photo = dir.appendingPathComponent("karte.\(image.ext)")
      let preview = dir.appendingPathComponent("vorschau.jpg")
      try image.data.write(to: photo)

      languages = recognitionLanguages(call.getString("lang"))
      var result = try scan(photo.path, preview: preview.path)
      if let jpeg = try? Data(contentsOf: preview) {
        result["preview"] = "data:image/jpeg;base64,\(jpeg.base64EncodedString())"
      }
      return result
    }
  }
}
