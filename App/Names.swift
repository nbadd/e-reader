import Foundation
import NaturalLanguage
import WebKit

/// Finds names in pages the reader has finished, on the device. The page combines these with its own clues.
final class Names: NSObject, WKScriptMessageHandlerWithReply {
    /// For each name, how often it looked like a person, a place and an organisation.
    nonisolated static func count(in text: String) -> [String: [Int]] {
        var found: [String: [Int]] = [:]
        let tagger = NLTagger(tagSchemes: [.nameType])
        tagger.string = text
        tagger.enumerateTags(in: text.startIndex..<text.endIndex, unit: .word, scheme: .nameType, options: [.omitWhitespace, .omitPunctuation, .omitOther, .joinNames]) { tag, range in
            let column: Int
            switch tag {
            case .some(.personalName): column = 0
            case .some(.placeName): column = 1
            case .some(.organizationName): column = 2
            default: return true
            }
            found[String(text[range]), default: [0, 0, 0]][column] += 1
            return true
        }
        return found
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) async -> (Any?, String?) {
        guard let text = message.body as? String else { return (nil, "Expected text") }
        let found = await Task.detached(priority: .utility) { Names.count(in: text) }.value
        return (found, nil)
    }
}
