import UIKit
import UniformTypeIdentifiers

// Gemeinsamer Ordner für den Abgleich mit Mac/PC. Aufbau und Regeln wie in
// public/syncFolder.js: je Gerät eine Datei, Bilder einzeln daneben, gelöscht
// wird nichts.
//
// Der Ordner liegt außerhalb der App (iCloud Drive, „Auf meinem iPhone“ …).
// iOS erlaubt den Zugriff nur über die Auswahl des Nutzers; ein „Lesezeichen“
// hält diese Erlaubnis über Neustarts hinweg.

final class SyncFolder {
  static let shared = SyncFolder()

  private static let folderName = "CollectODex-Abgleich"
  /// So lange darf iCloud eine Datei nachladen, bevor es beim nächsten Mal weitergeht.
  private static let readTimeout: TimeInterval = 30

  private let fm = FileManager.default
  private let waiting = DispatchQueue(label: "collectodex.sync.read", qos: .userInitiated, attributes: .concurrent)
  private var bookmarkFile: URL { LocalStore.shared.dataDir.appendingPathComponent("abgleich-ordner.bookmark") }

  // MARK: Ordner merken

  func remember(_ url: URL) throws {
    let open = url.startAccessingSecurityScopedResource()
    defer { if open { url.stopAccessingSecurityScopedResource() } }
    try fm.createDirectory(at: imagesDir(root(for: url)), withIntermediateDirectories: true)
    try saveBookmark(url)
  }

  func forget() throws {
    if fm.fileExists(atPath: bookmarkFile.path) { try fm.removeItem(at: bookmarkFile) }
  }

  private func saveBookmark(_ url: URL) throws {
    try fm.createDirectory(at: LocalStore.shared.dataDir, withIntermediateDirectories: true)
    try url.bookmarkData().write(to: bookmarkFile, options: .atomic)
  }

  func info() -> [String: Any]? {
    guard fm.fileExists(atPath: bookmarkFile.path) else { return nil }
    let found = try? withFolder { root in
      (root.deletingLastPathComponent().lastPathComponent, fm.fileExists(atPath: root.path))
    }
    // Die obersten Ordner tragen intern technische Namen.
    var name = Self.folderName
    switch found?.0 {
    case "com~apple~CloudDocs"?: name = "iCloud Drive / \(name)"
    case "File Provider Storage"?: name = "Auf meinem iPhone / \(name)"
    case let parent?: name = "\(parent) / \(name)"
    case nil: break
    }
    return ["name": name, "device": UIDevice.current.name, "available": found?.1 ?? false]
  }

  /// Öffnet den gemerkten Ordner für die Dauer von `work`.
  private func withFolder<T>(_ work: (URL) throws -> T) throws -> T {
    guard let data = try? Data(contentsOf: bookmarkFile) else { throw StoreError("Kein gemeinsamer Ordner gewählt.") }
    var stale = false
    let url = try URL(resolvingBookmarkData: data, bookmarkDataIsStale: &stale)
    let open = url.startAccessingSecurityScopedResource()
    defer { if open { url.stopAccessingSecurityScopedResource() } }
    if stale { try? saveBookmark(url) }
    return try work(root(for: url))
  }

  private func root(for chosen: URL) -> URL {
    chosen.lastPathComponent == Self.folderName ? chosen : chosen.appendingPathComponent(Self.folderName, isDirectory: true)
  }

  private func imagesDir(_ root: URL) -> URL { root.appendingPathComponent("bilder", isDirectory: true) }

  // MARK: Dateien

  private func file(_ root: URL, _ name: String) throws -> URL {
    guard name.range(of: "^geraet-[A-Za-z0-9-]{1,64}\\.json$", options: .regularExpression) != nil else {
      throw StoreError("Unzulässiger Dateiname.")
    }
    return root.appendingPathComponent(name)
  }

  /// Einträge eines Ordners unter ihrem echten Namen. Noch nicht geladene
  /// iCloud-Dateien heißen auf älteren Systemen `.<name>.icloud`.
  private func entries(_ dir: URL) throws -> [String: URL] {
    let urls = try fm.contentsOfDirectory(at: dir, includingPropertiesForKeys: [.contentModificationDateKey])
    return Dictionary(urls.map { url in
      let name = url.lastPathComponent
      let hidden = name.hasPrefix(".") && name.hasSuffix(".icloud")
      return (hidden ? String(name.dropFirst().dropLast(".icloud".count)) : name, url)
    }, uniquingKeysWith: { a, b in a.lastPathComponent.hasPrefix(".") ? b : a })
  }

  func list() throws -> [[String: Any]] {
    try withFolder { root in
      try entries(root).filter { (try? file(root, $0.key)) != nil }.map { name, url in
        let date = try? url.resourceValues(forKeys: [.contentModificationDateKey]).contentModificationDate
        return ["name": name, "modified": ((date?.timeIntervalSince1970 ?? 0) * 1000).rounded()]
      }
    }
  }

  func read(_ name: String) throws -> String? {
    try withFolder { root in
      let url = try file(root, name)
      guard try entries(root)[name] != nil else { return nil }
      return load(url).flatMap { String(data: $0, encoding: .utf8) }
    }
  }

  /// Liest abgestimmt mit iCloud: Fehlt die Datei noch auf dem Gerät, lädt das
  /// System sie dabei nach. nil, wenn das zu lange dauert oder scheitert.
  private func load(_ url: URL) -> Data? {
    let coordinator = NSFileCoordinator()
    let done = DispatchSemaphore(value: 0)
    let box = Box()
    waiting.async {
      var problem: NSError?
      coordinator.coordinate(readingItemAt: url, options: [], error: &problem) { box.data = try? Data(contentsOf: $0) }
      done.signal()
    }
    guard done.wait(timeout: .now() + Self.readTimeout) == .success else {
      coordinator.cancel()
      return nil
    }
    return box.data
  }

  private final class Box: @unchecked Sendable { var data: Data? }

  private func store(_ data: Data, at url: URL) throws {
    var problem: NSError?
    var result: Result<Void, Error> = .success(())
    NSFileCoordinator().coordinate(writingItemAt: url, options: .forReplacing, error: &problem) { target in
      result = Result { try data.write(to: target, options: .atomic) }
    }
    if let problem { throw problem }
    try result.get()
  }

  func write(_ name: String, json: String) throws {
    try withFolder { root in
      guard fm.fileExists(atPath: root.path) else { throw StoreError("Der gemeinsame Ordner ist nicht erreichbar.") }
      try store(Data(json.utf8), at: file(root, name))
    }
  }

  // MARK: Bilder

  func push(_ refs: [String]) throws -> [String: Any] {
    try withFolder { root in
      guard fm.fileExists(atPath: root.path) else { throw StoreError("Der gemeinsame Ordner ist nicht erreichbar.") }
      let dir = imagesDir(root)
      try fm.createDirectory(at: dir, withIntermediateDirectories: true)
      let there = try entries(dir)
      var copied = 0, failed = 0
      for ref in Set(refs) {
        guard let local = LocalStore.shared.imageFile(ref), there[local.lastPathComponent] == nil else { continue }
        do {
          try autoreleasepool { try store(Data(contentsOf: local), at: dir.appendingPathComponent(local.lastPathComponent)) }
          copied += 1
        } catch { failed += 1 }
      }
      return ["copied": copied, "failed": failed]
    }
  }

  func pull(_ refs: [String]) throws -> [String: Any] {
    try withFolder { root in
      let dir = imagesDir(root)
      let there = (try? entries(dir)) ?? [:]
      var copied = 0
      var missing: [String] = []
      for ref in refs {
        guard let name = LocalStore.imageName(ref), LocalStore.shared.imageFile(ref) == nil else { continue }
        let saved = autoreleasepool { () -> Bool in
          guard there[name] != nil, let data = load(dir.appendingPathComponent(name)), !data.isEmpty else { return false }
          return (try? LocalStore.shared.adoptImage(name, data: data)) != nil
        }
        if saved { copied += 1 } else { missing.append(ref) }
      }
      return ["copied": copied, "missing": missing]
    }
  }
}

/// Ordnerauswahl; hält sich selbst am Leben, bis der Nutzer entschieden hat.
final class FolderPicker: NSObject, UIDocumentPickerDelegate {
  private static var current: FolderPicker?
  private let done: (URL?) -> Void

  private init(_ done: @escaping (URL?) -> Void) { self.done = done }

  static func show(on parent: UIViewController, done: @escaping (URL?) -> Void) {
    let picker = FolderPicker(done)
    current = picker
    let controller = UIDocumentPickerViewController(forOpeningContentTypes: [.folder])
    controller.delegate = picker
    parent.present(controller, animated: true)
  }

  private func finish(_ url: URL?) {
    Self.current = nil
    done(url)
  }

  func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) { finish(urls.first) }
  func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) { finish(nil) }
}
