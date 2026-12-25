import Capacitor
import SwiftUI
import WebKit

struct CapacitorView: UIViewControllerRepresentable {
  func makeUIViewController(context: Context) -> CAPBridgeViewController { AppViewController() }
  func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

/// Web-Ansicht mit eigenem Bildschema und der Brücke zum iPhone.
final class AppViewController: CAPBridgeViewController {
  override func webViewConfiguration(for instanceConfiguration: InstanceConfiguration) -> WKWebViewConfiguration {
    let configuration = super.webViewConfiguration(for: instanceConfiguration)
    configuration.setURLSchemeHandler(ImageSchemeHandler(), forURLScheme: LocalStore.imageScheme)
    return configuration
  }

  override func capacitorDidLoad() {
    bridge?.registerPluginInstance(NativePlugin())
  }
}
