import SwiftUI
import WebKit

@main
struct EReaderApp: App {
    @StateObject private var reader = Reader()

    var body: some Scene {
        WindowGroup {
            ZStack {
                // Fills the strip behind the clock with the same colour as the page.
                reader.paper.ignoresSafeArea()
                WebContainer(webView: reader.webView)
                    .ignoresSafeArea(.container, edges: .bottom)
            }
            .preferredColorScheme(reader.night ? .dark : .light)
            .onOpenURL { reader.receive($0) }
        }
    }
}

struct WebContainer: UIViewRepresentable {
    let webView: WKWebView

    func makeUIView(context: Context) -> WKWebView { webView }
    func updateUIView(_ uiView: WKWebView, context: Context) {}
}
