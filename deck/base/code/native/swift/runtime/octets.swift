import Foundation

final class SeedByteBuilder {
    var data: Data

    init(_ capacity: Int = 256) {
        self.data = Data()
        self.data.reserveCapacity(capacity)
    }
}

// Raw byte buffers over swift. The currency value is Foundation Data.
enum octets {
    private static let hexDigits: [UInt8] = Array("0123456789abcdef".utf8)
    private static let hexDecodeTable: [UInt8] = {
        var table = [UInt8](repeating: 255, count: 256)
        for index in 0..<10 {
            table[48 + index] = UInt8(index)
        }
        for index in 0..<6 {
            table[65 + index] = UInt8(10 + index)
            table[97 + index] = UInt8(10 + index)
        }
        return table
    }()
    private static let base64Table: [UInt8] = {
        var table = [UInt8](repeating: 255, count: 256)
        let alphabet = Array("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/".utf8)
        for (index, character) in alphabet.enumerated() {
            table[Int(character)] = UInt8(index)
        }
        return table
    }()

    static func fromText(_ text: String) -> Data {
        return Data(text.utf8)
    }

    static func toText(_ value: Data) -> String {
        return String(decoding: value, as: UTF8.self)
    }

    static func isValidText(_ value: Data) -> Bool {
        return String(data: value, encoding: .utf8) != nil
    }

    static func tryDecodeUtf8(_ value: Data) -> String? {
        return String(data: value, encoding: .utf8)
    }

    static func toHex(_ value: Data) -> String {
        if value.isEmpty {
            return ""
        }
        var out = [UInt8]()
        out.reserveCapacity(value.count * 2)
        for byte in value {
            out.append(hexDigits[Int(byte >> 4)])
            out.append(hexDigits[Int(byte & 0x0f)])
        }
        return String(decoding: out, as: UTF8.self)
    }

    static func isValidHex(_ text: String) -> Bool {
        let utf8 = text.utf8
        if (utf8.count & 1) != 0 {
            return false
        }
        for byte in utf8 {
            if hexDecodeTable[Int(byte)] == 255 {
                return false
            }
        }
        return true
    }

    static func tryFromHex(_ text: String) -> Data? {
        let utf8 = text.utf8
        let count = utf8.count
        if count == 0 {
            return Data()
        }
        if (count & 1) != 0 {
            return nil
        }
        for byte in utf8 {
            if hexDecodeTable[Int(byte)] == 255 {
                return nil
            }
        }
        var out = [UInt8]()
        out.reserveCapacity(count >> 1)
        var iterator = utf8.makeIterator()
        while let first = iterator.next(), let second = iterator.next() {
            let high = hexDecodeTable[Int(first)]
            let low = hexDecodeTable[Int(second)]
            out.append((high << 4) | low)
        }
        return Data(out)
    }

    static func fromHex(_ text: String) -> Data {
        return tryFromHex(text) ?? Data()
    }

    static func toBase64(_ value: Data) -> String {
        return value.base64EncodedString()
    }

    private static func isValidBase64Buffer(_ bytes: UnsafeBufferPointer<UInt8>) -> Bool {
        let count = bytes.count
        if count == 0 {
            return true
        }
        if (count & 3) != 0 {
            return false
        }
        var pad = 0
        if bytes[count - 1] == 61 {
            pad = 1
            if bytes[count - 2] == 61 {
                pad = 2
            }
        }
        let dataEnd = count - pad
        for index in 0..<dataEnd {
            if base64Table[Int(bytes[index])] == 255 {
                return false
            }
        }
        if pad == 2 {
            let previous = base64Table[Int(bytes[count - 3])]
            if (previous & 0x0f) != 0 {
                return false
            }
        } else if pad == 1 {
            let previous = base64Table[Int(bytes[count - 2])]
            if (previous & 0x03) != 0 {
                return false
            }
        }
        return true
    }

    static func isValidBase64(_ text: String) -> Bool {
        if let valid = text.utf8.withContiguousStorageIfAvailable({ isValidBase64Buffer($0) }) {
            return valid
        }
        let bytes = Array(text.utf8)
        return bytes.withUnsafeBufferPointer { isValidBase64Buffer($0) }
    }

    static func tryFromBase64(_ text: String) -> Data? {
        if text.isEmpty {
            return Data()
        }
        if !isValidBase64(text) {
            return nil
        }
        return Data(base64Encoded: text)
    }

    static func fromBase64(_ text: String) -> Data {
        return tryFromBase64(text) ?? Data()
    }

    static func length(_ value: Data) -> Int {
        return value.count
    }

    static func concat(_ left: Data, _ right: Data) -> Data {
        var out = Data(capacity: left.count + right.count)
        out.append(left)
        out.append(right)
        return out
    }

    static func join(_ chunks: SeedList<Data>) -> Data {
        var total = 0
        for chunk in chunks.data {
            total += chunk.count
        }
        var out = Data(capacity: total)
        for chunk in chunks.data {
            out.append(chunk)
        }
        return out
    }

    static func slice(_ value: Data, _ start: Int, _ end: Int) -> Data {
        let len = value.count
        let lo = max(0, min(len, start))
        let hi = max(lo, min(len, end))
        if lo >= hi {
            return Data()
        }
        return value.subdata(in: lo..<hi)
    }

    static func builderMake() -> SeedByteBuilder {
        return SeedByteBuilder(256)
    }

    static func builderReserve(_ handle: SeedByteBuilder, _ additional: Int) {
        if additional > 0 {
            handle.data.reserveCapacity(handle.data.count + additional)
        }
    }

    static func builderAppend(_ handle: SeedByteBuilder, _ chunk: Data) {
        handle.data.append(chunk)
    }

    static func builderAppendByte(_ handle: SeedByteBuilder, _ byte: Int) {
        handle.data.append(UInt8(truncatingIfNeeded: byte))
    }

    static func builderSetByte(_ handle: SeedByteBuilder, _ offset: Int, _ byte: Int) {
        if offset >= 0 && offset < handle.data.count {
            handle.data[offset] = UInt8(truncatingIfNeeded: byte)
        }
    }

    static func builderAppendText(_ handle: SeedByteBuilder, _ text: String) {
        handle.data.append(contentsOf: text.utf8)
    }

    static func builderLength(_ handle: SeedByteBuilder) -> Int {
        return handle.data.count
    }

    static func builderClear(_ handle: SeedByteBuilder) {
        handle.data.removeAll(keepingCapacity: true)
    }

    static func builderFinish(_ handle: SeedByteBuilder) -> Data {
        return handle.data
    }

    static func tryDecodeTextBox(_ value: Data) -> Any {
        return tryDecodeUtf8(value).map { $0 as Any } ?? (NSNull() as Any)
    }

    static func tryFromHexBox(_ text: String) -> Any {
        return tryFromHex(text).map { $0 as Any } ?? (NSNull() as Any)
    }

    static func tryFromBase64Box(_ text: String) -> Any {
        return tryFromBase64(text).map { $0 as Any } ?? (NSNull() as Any)
    }

    static func tryIsPresent(_ value: Any) -> Bool {
        return !(value is NSNull)
    }

    static func tryAsText(_ value: Any) -> String {
        return (value as? String) ?? ""
    }

    static func tryAsBytes(_ value: Any) -> Data {
        return (value as? Data) ?? Data()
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

    static func toByteList(_ value: Data) -> [Int] {
        return value.map { Int($0) }
    }

    static func fromByteList(_ values: SeedList<Int>) -> Data {
        return Data(values.data.map { UInt8(truncatingIfNeeded: $0) })
    }

    static func utf8ByteLength(_ value: String) -> Int {
        return value.utf8.count
    }
}
