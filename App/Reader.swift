import SwiftUI
import WebKit

/// Runs the reader page that ships inside the app, and hands it books opened from other apps.
final class Reader: NSObject, ObservableObject, WKScriptMessageHandler, WKNavigationDelegate {
    @Published private(set) var night = false
    let webView: WKWebView

    private var pageIsReady = false
    private var waiting: [String] = []

    /// Matches --bg in web/index.html.
    var paper: Color { night ? Color(red: 18 / 255, green: 18 / 255, blue: 18 / 255) : .white }

    override init() {
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(AppFiles(), forURLScheme: AppFiles.scheme)
        webView = WKWebView(frame: .zero, configuration: config)
        super.init()

        webView.configuration.userContentController.add(self, name: "reader")
        webView.configuration.userContentController.addScriptMessageHandler(Names(), contentWorld: .page, name: "names")
        webView.navigationDelegate = self
        webView.isOpaque = false
        webView.backgroundColor = .clear
        webView.scrollView.backgroundColor = .clear
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.allowsLinkPreview = false
        #if DEBUG
        webView.isInspectable = true
        #endif
        load()
    }

    private func load() {
        pageIsReady = false
        webView.load(URLRequest(url: AppFiles.home))
    }

    // MARK: Messages from the page

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any] else { return }
        if let on = body["night"] as? Bool { night = on }
        if body["ready"] != nil {
            pageIsReady = true
            let names = waiting
            waiting = []
            names.forEach(openInPage)
        }
        if let name = body["done"] as? String {
            try? FileManager.default.removeItem(at: AppFiles.inboxFile(name))
        }
    }

    // MARK: Books from Files, Mail and the share sheet

    func receive(_ url: URL) {
        guard url.isFileURL else { return }
        let scoped = url.startAccessingSecurityScopedResource()
        defer { if scoped { url.stopAccessingSecurityScopedResource() } }

        let name = url.lastPathComponent
        let copy = AppFiles.inboxFile(name)
        do {
            try FileManager.default.createDirectory(at: AppFiles.inbox, withIntermediateDirectories: true)
            try? FileManager.default.removeItem(at: copy)
            try FileManager.default.copyItem(at: url, to: copy)
        } catch {
            print("Could not copy \(name): \(error)")
            return
        }
        if pageIsReady { openInPage(name) } else { waiting.append(name) }
    }

    private func openInPage(_ name: String) {
        webView.callAsyncJavaScript("window.openFromApp(name)", arguments: ["name": name], in: nil, in: .page, completionHandler: nil)
    }

    // MARK: Navigation

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url, let scheme = url.scheme?.lowercased() else { return decisionHandler(.cancel) }
        if scheme == AppFiles.scheme || scheme == "about" { return decisionHandler(.allow) }
        if scheme == "http" || scheme == "https" { UIApplication.shared.open(url) }
        decisionHandler(.cancel)
    }

    /// iOS can stop the page to free memory. The page saves its place as it goes, so it can simply start again.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { load() }
}
