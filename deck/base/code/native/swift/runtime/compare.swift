// Deep structural equality over Any: identical scalars are equal, two dynamic lists are equal when their
// sizes match and every element pair is deep-equal, and anything else answers false.
enum compareRuntime {
    static func deepEqual(_ a: Any, _ b: Any) -> Bool {
        if let x = a as? String, let y = b as? String { return x.utf8.elementsEqual(y.utf8) }
        if let x = a as? Int, let y = b as? Int { return x == y }
        if let x = a as? Double, let y = b as? Double { return x == y }
        if let x = a as? Int, let y = b as? Double {
            return y.isFinite && y >= -9223372036854775808.0 && y < 9223372036854775808.0 && y.truncatingRemainder(dividingBy: 1.0) == 0.0 && Int64(y) == Int64(x)
        }
        if let x = a as? Double, let y = b as? Int {
            return x.isFinite && x >= -9223372036854775808.0 && x < 9223372036854775808.0 && x.truncatingRemainder(dividingBy: 1.0) == 0.0 && Int64(x) == Int64(y)
        }
        if let x = a as? Bool, let y = b as? Bool { return x == y }
        if a is Void && b is Void { return true }

        if let x = a as? SeedList<Any>, let y = b as? SeedList<Any> {
            if x.data.count != y.data.count { return false }

            for i in 0..<x.data.count {
                if !deepEqual(x.data[i], y.data[i]) { return false }
            }

            return true
        }

        if let x = a as? SeedList<String>, let y = b as? SeedList<String> {
            if x.data.count != y.data.count { return false }
            for i in 0..<x.data.count {
                if !x.data[i].utf8.elementsEqual(y.data[i].utf8) { return false }
            }
            return true
        }
        if let x = a as? SeedList<Int>, let y = b as? SeedList<Int> { return x.data == y.data }
        if let x = a as? SeedList<Double>, let y = b as? SeedList<Double> { return x.data == y.data }
        if let x = a as? SeedList<Bool>, let y = b as? SeedList<Bool> { return x.data == y.data }

        return false
    }

    static func numeric(_ v: Any) -> Double {
        if let n = v as? Int { return Double(n) }
        if let n = v as? Double { return n }
        return Double.nan
    }

    static func contains(_ list: Any, _ value: Any) -> Bool {
        guard let items = list as? SeedList<Any> else { return false }

        for item in items.data {
            if deepEqual(item, value) { return true }
        }

        return false
    }

    static func asText(_ v: Any) -> String {
        (v as? String) ?? ""
    }

    // JSON's null is Foundation's NSNull (runtime/json.swift), false as JavaScript's `Boolean(null)` is (item
    // term-self-host-001-1379). Told by its type's name, so this shim needs no json shim or Foundation beside it
    static func isTruthy(_ v: Any) -> Bool {
        if String(describing: type(of: v)) == "NSNull" { return false }
        if let b = v as? Bool { return b }
        if let n = v as? Int { return n != 0 }
        if let n = v as? Double { return !n.isNaN && n != 0 }
        if let s = v as? String { return !s.isEmpty }
        return !(v is Void)
    }

    static func above(_ a: Any, _ b: Any) -> Bool {
        numeric(a) > numeric(b)
    }

    static func below(_ a: Any, _ b: Any) -> Bool {
        numeric(a) < numeric(b)
    }

    static func gap(_ a: Any, _ b: Any) -> Double {
        abs(numeric(a) - numeric(b))
    }
}
