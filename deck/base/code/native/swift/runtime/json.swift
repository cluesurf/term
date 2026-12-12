import Foundation

// A JSON object or array is a REFERENCE here, as it is on TypeScript (a JS object) and Kotlin (a MutableMap): `setField`
// and `pushItem` write into the value they are given and hand it back. They copied a Swift Dictionary or Array on every
// write until 2026-10-02, which made building an object of n fields O(n^2) and, worse, left a value read through a second
// name unchanged where every other backend changed it. Parsed values are boxed the same way, so a parsed object can be
// written into, and `stringify` unboxes them for JSONSerialization.
final class JsonObject {
    var fields: [String: Any] = [:]
    var order: [String] = []
    func set(_ key: String, _ value: Any) {
        if fields.updateValue(value, forKey: key) == nil { order.append(key) }
    }
}

final class JsonArray {
    var items: [Any] = []
    init(_ items: [Any] = []) { self.items = items }
}

// Walks the text JSONSerialization already accepted, so an object's keys come out in the document's order. Foundation
// hands an object back as an unordered Dictionary, and the keys were sorted until item 0940, where TypeScript, Rust and
// Kotlin keep the document's order. Every value is still Foundation's own (NSNumber, CFBoolean, String, NSNull): the walk
// reads only where each member starts, and pairs it with the value Foundation parsed.
struct JsonOrder {
    let bytes: [UInt8]
    var at = 0

    mutating func space() {
        while at < bytes.count, bytes[at] == 0x20 || bytes[at] == 0x09 || bytes[at] == 0x0A || bytes[at] == 0x0D { at += 1 }
    }
    // past a string whose opening quote is at `at`, answering whether it held an escape
    mutating func skipText() -> Bool {
        var escaped = false
        at += 1
        while at < bytes.count, bytes[at] != 0x22 {
            if bytes[at] == 0x5C { escaped = true; at += 1 }
            at += 1
        }
        at += 1
        return escaped
    }
    // past any one value starting at `at`
    mutating func skip() {
        space()
        guard at < bytes.count else { return }
        let head = bytes[at]
        if head == 0x22 { _ = skipText(); return }
        if head == 0x7B || head == 0x5B {
            var depth = 0
            while at < bytes.count {
                let byte = bytes[at]
                if byte == 0x22 { _ = skipText(); continue }
                if byte == 0x7B || byte == 0x5B { depth += 1 }
                if byte == 0x7D || byte == 0x5D {
                    depth -= 1
                    if depth == 0 { at += 1; return }
                }
                at += 1
            }
            return
        }
        while at < bytes.count, ![0x2C, 0x7D, 0x5D, 0x20, 0x09, 0x0A, 0x0D].contains(bytes[at]) { at += 1 }
    }
    // the key whose quote is at `at`, decoded the way Foundation decoded it
    mutating func key() -> String {
        let start = at
        let escaped = skipText()
        if !escaped { return String(decoding: bytes[(start + 1)..<(at - 1)], as: UTF8.self) }
        let data = Data(bytes[start..<at])
        return (try? JSONSerialization.jsonObject(with: data, options: [.fragmentsAllowed])) as? String ?? ""
    }
    // Foundation's value at `at` into boxes, an object's keys in the text's order
    mutating func box(_ value: Any) -> Any {
        space()
        if let dict = value as? [String: Any] {
            // each key at its first place with its last member's value, as JSON.parse keeps a repeated key. Foundation
            // keeps the first member's value, so a repeated key's last value is parsed again from its own text
            var order: [String] = []
            var last: [String: Range<Int>] = [:]
            var repeated: Set<String> = []
            at += 1
            space()
            while at < bytes.count, bytes[at] == 0x22 {
                let name = key()
                space()
                at += 1
                space()
                let start = at
                skip()
                if last.updateValue(start..<at, forKey: name) == nil { order.append(name) } else { repeated.insert(name) }
                space()
                if at < bytes.count, bytes[at] == 0x2C { at += 1; space() }
            }
            if at < bytes.count { at += 1 }
            let end = at
            let object = JsonObject()
            for name in order {
                let range = last[name]!
                if repeated.contains(name) {
                    let data = Data(bytes[range])
                    guard let field = try? JSONSerialization.jsonObject(with: data, options: [.fragmentsAllowed]) else { continue }
                    var walk = JsonOrder(bytes: Array(data))
                    object.set(name, walk.box(field))
                    continue
                }
                guard let field = dict[name] else { continue }
                at = range.lowerBound
                object.set(name, box(field))
            }
            // a key the walk did not find keeps Foundation's value, after the rest
            for name in dict.keys.sorted() where object.fields[name] == nil { object.set(name, JsonOrder.plainBox(dict[name]!)) }
            at = end
            return object
        }
        if let array = value as? [Any] {
            at += 1
            var items: [Any] = []
            for item in array {
                space()
                items.append(box(item))
                space()
                if at < bytes.count, bytes[at] == 0x2C { at += 1 }
            }
            space()
            if at < bytes.count { at += 1 }
            return JsonArray(items)
        }
        let start = at
        skip()
        return JsonOrder.nearest(value, bytes[start..<at])
    }
    // a number as the float nearest its text, as JSON.parse reads it. Foundation reads a number past 64 bits or past
    // seventeen digits as a Decimal, whose doubleValue can be one float off (`123456789012345680000`, item 1696), while
    // Double(String) rounds right. A number Foundation already read right, and every other value, is kept as it is
    static func nearest(_ value: Any, _ text: ArraySlice<UInt8>) -> Any {
        guard let number = value as? NSNumber, CFGetTypeID(number) != CFBooleanGetTypeID(),
              let double = Double(String(decoding: text, as: UTF8.self)), double != number.doubleValue else { return value }
        return NSNumber(value: double)
    }
    // boxes with no text to read the order from
    static func plainBox(_ value: Any) -> Any {
        if let dict = value as? [String: Any] {
            let object = JsonObject()
            for key in dict.keys.sorted() { object.set(key, plainBox(dict[key]!)) }
            return object
        }
        if let array = value as? [Any] { return JsonArray(array.map(plainBox)) }
        return value
    }
}

enum json {
    // boxes back into what JSONSerialization writes
    static func plain(_ value: Any) -> Any {
        if let object = value as? JsonObject { return object.fields.mapValues(plain) }
        if let array = value as? JsonArray { return array.items.map(plain) }
        return value
    }
    static func parse(_ text: String) -> Any {
        guard let data = text.data(using: .utf8),
              let value = try? JSONSerialization.jsonObject(with: data, options: [.fragmentsAllowed]) else { return NSNull() }
        var walk = JsonOrder(bytes: Array(data))
        // a byte order mark Foundation reads past
        if walk.bytes.starts(with: [0xEF, 0xBB, 0xBF]) { walk.at = 3 }
        return walk.box(value)
    }
    static func stringify(_ value: Any) -> String { return written(value) }
    // a number is spelled as JSON.stringify spells it, bare or at any depth (item 1854): ECMAScript's Number toString
    // layout over the shortest digits that read back to the same float (Double's description), so `0.3` inside an
    // object where JSONSerialization wrote its seventeen digits `0.29999999999999999`, and `1e-7` where a bare one was
    // `1e-07`. Negative zero is `0`, and NaN or an infinity is `null`
    static func number(_ x: Double) -> String {
        if x.isNaN || x.isInfinite { return "null" }
        if x == 0 { return "0" }
        if x == x.rounded(), abs(x) <= 9007199254740992 { return String(Int64(x)) }
        let shortest = abs(x).description.lowercased()
        let halves = shortest.split(separator: "e", omittingEmptySubsequences: false)
        let exponent = halves.count > 1 ? (Int(halves[1]) ?? 0) : 0
        let pieces = halves[0].split(separator: ".", omittingEmptySubsequences: false)
        let whole = String(pieces[0])
        var all = Array(whole + (pieces.count > 1 ? String(pieces[1]) : ""))
        var n = whole.count + exponent
        while all.count > 1 && all.first == "0" { all.removeFirst(); n -= 1 }
        while all.count > 1 && all.last == "0" { all.removeLast() }
        let k = all.count
        let digits = String(all)
        var body: String
        if k <= n && n <= 21 {
            body = digits + String(repeating: "0", count: n - k)
        } else if 0 < n && n <= 21 {
            body = String(all[0..<n]) + "." + String(all[n...])
        } else if -6 < n && n <= 0 {
            body = "0." + String(repeating: "0", count: -n) + digits
        } else {
            let e = n - 1
            body = (k == 1 ? digits : String(all[0..<1]) + "." + String(all[1...])) + "e" + (e < 0 ? "-" : "+") + String(abs(e))
        }
        return x < 0 ? "-" + body : body
    }
    // an object is written in its own key order, as on TypeScript and Kotlin. Through a Swift Dictionary the order was
    // the hash's, which differs from one run to the next (`{"y":2,"x":"a"}` one run in two); each scalar and key is still
    // spelled by JSONSerialization, with a slash left plain as JSON.stringify writes it (`"a/b"`, never `"a\/b"`, item 0939)
    static func written(_ value: Any) -> String {
        if let object = value as? JsonObject {
            let parts = object.order.map { key in "\(written(key)):\(written(object.fields[key]!))" }
            return "{\(parts.joined(separator: ","))}"
        }
        if let array = value as? JsonArray { return "[\(array.items.map(written).joined(separator: ","))]" }
        if let held = value as? NSNumber, CFGetTypeID(held) != CFBooleanGetTypeID() { return number(held.doubleValue) }
        guard let data = try? JSONSerialization.data(withJSONObject: plain(value), options: [.fragmentsAllowed, .withoutEscapingSlashes]) else { return "" }
        return String(data: data, encoding: .utf8) ?? ""
    }
    static func getField(_ value: Any, _ key: String) -> Any { return (value as? JsonObject)?.fields[key] ?? NSNull() }
    static func getItem(_ value: Any, _ index: Int) -> Any {
        guard let array = value as? JsonArray, index >= 0, index < array.items.count else { return NSNull() }
        return array.items[index]
    }
    static func asNumber(_ value: Any) -> Double { return (value as? NSNumber)?.doubleValue ?? 0 }
    static func asText(_ value: Any) -> String { return value as? String ?? "" }
    static func asBoolean(_ value: Any) -> Bool { return (value as? NSNumber)?.boolValue ?? false }
    static func isNull(_ value: Any) -> Bool { return value is NSNull }
    static func makeObject() -> Any { return JsonObject() }
    static func setField(_ value: Any, _ key: String, _ field: Any) -> Any {
        guard let object = value as? JsonObject else { return value }
        object.set(key, field)
        return object
    }
    static func makeArray() -> Any { return JsonArray() }
    static func pushItem(_ value: Any, _ item: Any) -> Any {
        guard let array = value as? JsonArray else { return value }
        array.items.append(item)
        return array
    }
    static func fromText(_ value: String) -> Any { return value }
    static func fromNumber(_ value: Double) -> Any { return value }
    static func fromNumber(_ value: Int) -> Any { return Double(value) }
    static func fromBoolean(_ value: Bool) -> Any { return value }
    static func makeNull() -> Any { return NSNull() }
    // the shape questions: what a parsed value is, so a reader can walk it without guessing
    static func isArray(_ value: Any) -> Bool { return value is JsonArray }
    static func isObject(_ value: Any) -> Bool { return value is JsonObject }
    static func isText(_ value: Any) -> Bool { return value is String }
    static func isBoolean(_ value: Any) -> Bool {
        guard let number = value as? NSNumber else { return false }
        return CFGetTypeID(number) == CFBooleanGetTypeID()
    }
    static func arraySize(_ value: Any) -> Int { return (value as? JsonArray)?.items.count ?? 0 }
    static func arrayItem(_ value: Any, _ index: Int) -> Any { return getItem(value, index) }
    static func objectKeys(_ value: Any) -> [String] { return (value as? JsonObject)?.order ?? [] }
}
