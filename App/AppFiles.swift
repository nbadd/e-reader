import Foundation
import WebKit

/// Serves the bundled page at reader://app/. A fixed address, unlike file://, gives the page storage that lasts.
final class AppFiles: NSObject, WKURLSchemeHandler {
    static let scheme = "reader"
    static let home = URL(string: "reader://app/index.html")!

    /// Books on their way in from other apps.
    static var inbox: URL {
        FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("inbox", isDirectory: true)
    }

    static func inboxFile(_ name: String) -> URL {
        inbox.appendingPathComponent((name as NSString).lastPathComponent)
    }

    private let types = ["html": "text/html; charset=utf-8", "js": "text/javascript; charset=utf-8", "css": "text/css; charset=utf-8"]

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url, let file = file(for: url), let data = try? Data(contentsOf: file) else {
            respond(to: task, status: 404, type: "text/plain", data: Data())
            return
        }
        respond(to: task, status: 200, type: types[file.pathExtension.lowercased()] ?? "application/octet-stream", data: data)
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}

    private func file(for url: URL) -> URL? {
        let parts = url.pathComponents.filter { $0 != "/" }
        guard !parts.isEmpty, !parts.contains("..") else { return nil }
        if parts.count == 2, parts[0] == "inbox" { return Self.inboxFile(parts[1]) }
        return Bundle.main.resourceURL?.appendingPathComponent("web").appendingPathComponent(parts.joined(separator: "/"))
    }

    private func respond(to task: WKURLSchemeTask, status: Int, type: String, data: Data) {
        let headers = ["Content-Type": type, "Content-Length": String(data.count), "Cache-Control": "no-cache"]
        guard let url = task.request.url, let response = HTTPURLResponse(url: url, statusCode: status, httpVersion: "HTTP/1.1", headerFields: headers) else { return }
        task.didReceive(response)
        task.didReceive(data)
        task.didFinish()
    }
}
