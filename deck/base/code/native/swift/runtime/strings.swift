// Named `strings`, not `text`: a runtime's namespace sits in the program's own, and the render runtime has a task
// `text` (a text node), so a program reaching both did not build (native-dom-0042).
import Foundation

enum strings {
    static func concat(_ a: String, _ b: String) -> String { return a + b }
    static func fromValue(_ v: Any) -> String {
        if let s = v as? String { return s }
        if let n = v as? Int { return String(n) }
        if let n = v as? Double { return String(n) }
        if let b = v as? Bool { return String(b) }
        return ""
    }
    static func upper(_ s: String) -> String { return s.uppercased() }
    static func lower(_ s: String) -> String { return s.lowercased() }
    static func trim(_ s: String) -> String { return s.trimmingCharacters(in: .whitespacesAndNewlines) }
    static func repeated(_ s: String, _ n: Int) -> String { return (n <= 0 || s.isEmpty) ? "" : String(repeating: s, count: n) }
    static func contains(_ s: String, _ part: String) -> Bool { return s.contains(part) }
    static func startsWith(_ s: String, _ prefix: String) -> Bool { return s.hasPrefix(prefix) }
    static func endsWith(_ s: String, _ suffix: String) -> Bool { return s.hasSuffix(suffix) }
    static func replace(_ s: String, _ from: String, _ to: String) -> String { return s.replacingOccurrences(of: from, with: to) }
    static func slice(_ s: String, _ start: Int, _ end: Int) -> String {
        if end <= 0 || start >= end { return "" }
        let begin = Swift.max(0, start)
        let scalars = s.unicodeScalars
        guard let startIdx = scalars.index(scalars.startIndex, offsetBy: begin, limitedBy: scalars.endIndex) else { return "" }
        let endIdx = scalars.index(startIdx, offsetBy: end - begin, limitedBy: scalars.endIndex) ?? scalars.endIndex
        return String(scalars[startIdx..<endIdx])
    }
}
