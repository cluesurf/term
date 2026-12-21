import Foundation

// Minimal raw byte buffer and host UTF-8 primitives over Swift.
enum octets {
    static func fromText(_ text: String) -> Data {
        return Data(text.utf8)
    }

    static func toText(_ value: Data) -> String {
        return String(decoding: value, as: UTF8.self)
    }

    static func tryDecodeTextBox(_ value: Data) -> Any {
        return String(data: value, encoding: .utf8).map { $0 as Any } ?? (NSNull() as Any)
    }

    static func tryIsPresent(_ value: Any) -> Bool {
        return !(value is NSNull)
    }

    static func tryAsText(_ value: Any) -> String {
        return (value as? String) ?? ""
    }

    static func length(_ value: Data) -> Int {
        return value.count
    }

    static func allocate(_ count: Int) -> Data {
        return Data(count: max(0, count))
    }

    static func byteAt(_ value: Data, _ index: Int) -> Int {
        if index < 0 || index >= value.count {
            return -1
        }
        return Int(value[value.index(value.startIndex, offsetBy: index)])
    }

    static func fromByteList(_ values: SeedList<Int>) -> Data {
        return Data(values.data.map { UInt8(truncatingIfNeeded: $0) })
    }

    static func utf8ByteLength(_ value: String) -> Int {
        return value.utf8.count
    }
}
