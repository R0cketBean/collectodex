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
    CAPPluginMethod(#selector(readPriceGuide)),
    CAPPluginMethod(#selector(warmUpScanner)),
    CAPPluginMethod(#selector(recognizeCard)),
    CAPPluginMethod(#selector(syncChooseFolder)),
    CAPPluginMethod(#selector(syncFolderInfo)),
    CAPPluginMethod(#selector(syncForgetFolder)),
    CAPPluginMethod(#selector(syncListFiles)),
    CAPPluginMethod(#selector(syncReadFile)),
    CAPPluginMethod(#selector(syncWriteFile)),
    CAPPluginMethod(#selector(syncPushImages)),
    CAPPluginMethod(#selector(syncPullImages)),
    CAPPluginMethod(#selector(shareBackup)),
  ]

  // Nacheinander, damit Schreiben und Lesen eines Schlüssels sich nicht überholen.
  private let storeQueue = DispatchQueue(label: "collectodex.store", qos: .userInitiated)
  // Eigene Schlange: Eine Erkennung soll das Speichern nicht aufhalten.
  private let scanQueue = DispatchQueue(label: "collectodex.scan", qos: .userInitiated)

  // Eigene Schlange: Das Nachladen aus iCloud kann dauern.
  private let syncQueue = DispatchQueue(label: "collectodex.sync", qos: .userInitiated)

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

  private static let priceGuide = URL(string: "https://downloads.s3.cardmarket.com/productCatalog/priceGuide/price_guide_6.json")!

  /// Ausschnitt der Preisübersicht von Cardmarket. Die Adresse steht fest,
  /// die Oberfläche bestimmt nur den Ausschnitt (wie public/priceGuide.js).
  @objc func readPriceGuide(_ call: CAPPluginCall) {
    guard let start = call.getInt("start"), let length = call.getInt("length"),
      start >= 0, start < 1 << 40, (1...256 * 1024).contains(length)
    else {
      call.reject("Ungültiger Ausschnitt.")
      return
    }
    var request = URLRequest(url: Self.priceGuide, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 15)
    request.setValue("bytes=\(start)-\(start + length - 1)", forHTTPHeaderField: "Range")
    Task {
      do {
        let (bytes, response) = try await URLSession.shared.bytes(for: request)
        // Ohne Teilabruf käme die ganze Datei: dann lieber keine Preise.
        guard let http = response as? HTTPURLResponse, http.statusCode == 206,
          let total = http.value(forHTTPHeaderField: "Content-Range")?.split(separator: "/").last.flatMap({ Int($0) })
        else {
          bytes.task.cancel()
          call.reject("Preisübersicht nicht lesbar.")
          return
        }
        var data = Data()
        data.reserveCapacity(length)
        for try await byte in bytes { data.append(byte) }
        call.resolve(["text": String(decoding: data, as: UTF8.self), "total": total])
      } catch {
        call.reject(error.localizedDescription)
      }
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

  // MARK: Abgleich

  /// Wie `run`, darf aber zu Ende laufen, wenn die App gerade in den Hintergrund geht.
  private func runSync(_ call: CAPPluginCall, _ work: @escaping () throws -> [String: Any]) {
    let app = UIApplication.shared
    DispatchQueue.main.async {
      var task = UIBackgroundTaskIdentifier.invalid
      let end = {
        guard task != .invalid else { return }
        app.endBackgroundTask(task)
        task = .invalid
      }
      task = app.beginBackgroundTask(withName: "Abgleich", expirationHandler: end)
      self.run(self.syncQueue, call) {
        defer { DispatchQueue.main.async(execute: end) }
        return try work()
      }
    }
  }

  private func refs(_ call: CAPPluginCall) -> [String] { (call.getArray("refs") ?? []).compactMap { $0 as? String } }

  @objc func syncChooseFolder(_ call: CAPPluginCall) {
    DispatchQueue.main.async {
      guard let parent = self.bridge?.viewController else { return call.reject("Keine Ansicht.") }
      FolderPicker.show(on: parent) { url in
        guard let url else { return call.resolve(["info": NSNull()]) }
        self.runSync(call) {
          try SyncFolder.shared.remember(url)
          return ["info": SyncFolder.shared.info() ?? NSNull()]
        }
      }
    }
  }

  @objc func syncFolderInfo(_ call: CAPPluginCall) {
    run(syncQueue, call) { ["info": SyncFolder.shared.info() ?? NSNull()] }
  }

  @objc func syncForgetFolder(_ call: CAPPluginCall) {
    run(syncQueue, call) {
      try SyncFolder.shared.forget()
      return [:]
    }
  }

  @objc func syncListFiles(_ call: CAPPluginCall) {
    runSync(call) { ["files": try SyncFolder.shared.list()] }
  }

  @objc func syncReadFile(_ call: CAPPluginCall) {
    runSync(call) { ["json": try SyncFolder.shared.read(self.text(call, "name")) ?? NSNull()] }
  }

  @objc func syncWriteFile(_ call: CAPPluginCall) {
    runSync(call) {
      try SyncFolder.shared.write(self.text(call, "name"), json: self.text(call, "json"))
      return [:]
    }
  }

  @objc func syncPushImages(_ call: CAPPluginCall) {
    runSync(call) { try SyncFolder.shared.push(self.refs(call)) }
  }

  @objc func syncPullImages(_ call: CAPPluginCall) {
    runSync(call) { try SyncFolder.shared.pull(self.refs(call)) }
  }

  /// Verschickt eine Sicherung über das Teilen-Menü (AirDrop, Dateien …).
  @objc func shareBackup(_ call: CAPPluginCall) {
    syncQueue.async {
      do {
        let name = try self.text(call, "name")
        guard name.range(of: "^[A-Za-z0-9-]+\\.json$", options: .regularExpression) != nil else {
          throw StoreError("Unzulässiger Dateiname.")
        }
        let file = FileManager.default.temporaryDirectory.appendingPathComponent(name)
        try Data(self.text(call, "json").utf8).write(to: file, options: .atomic)
        DispatchQueue.main.async {
          guard let parent = self.bridge?.viewController else { return call.reject("Keine Ansicht.") }
          let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
          sheet.completionWithItemsHandler = { _, sent, _, _ in
            try? FileManager.default.removeItem(at: file)
            call.resolve(["sent": sent])
          }
          parent.present(sheet, animated: true)
        }
      } catch {
        call.reject(error.localizedDescription)
      }
    }
  }
}
