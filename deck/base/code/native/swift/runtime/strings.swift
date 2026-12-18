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
    static func repeated(_ s: String, _ n: Int) -> String { return String(repeating: s, count: Swift.max(0, n)) }
    static func contains(_ s: String, _ part: String) -> Bool { return s.contains(part) }
    static func startsWith(_ s: String, _ prefix: String) -> Bool { return s.hasPrefix(prefix) }
    static func endsWith(_ s: String, _ suffix: String) -> Bool { return s.hasSuffix(suffix) }
    static func replace(_ s: String, _ from: String, _ to: String) -> String { return s.replacingOccurrences(of: from, with: to) }
    static func slice(_ s: String, _ start: Int, _ end: Int) -> String {
        let clampedStart = max(0, start)
        let clampedEnd = max(clampedStart, end)
        if clampedStart >= clampedEnd { return "" }
        if let startIdx = s.index(s.startIndex, offsetBy: clampedStart, limitedBy: s.endIndex) {
            let endIdx = s.index(startIdx, offsetBy: clampedEnd - clampedStart, limitedBy: s.endIndex) ?? s.endIndex
            return String(s[startIdx..<endIdx])
        }
        return ""
    }
}
