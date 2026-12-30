import Foundation
let text = try! String(contentsOfFile: CommandLine.arguments[1], encoding: .utf8)
print(String(data: try! JSONSerialization.data(withJSONObject: Names.count(in: text)), encoding: .utf8)!)
