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
    private static let base64Table: [UInt8] = {
        var table = [UInt8](repeating: 255, count: 128)
        let alphabet = Array("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/".utf8)
        for (idx, ch) in alphabet.enumerated() {
            table[Int(ch)] = UInt8(idx)
        }
        return table
    }()

    private static func hexNibble(_ byte: UInt8) -> UInt8 {
        if byte >= 48 && byte <= 57 { return byte - 48 }
        if byte >= 65 && byte <= 70 { return byte - 55 }
        if byte >= 97 && byte <= 102 { return byte - 87 }
        return 255
    }

    static func fromText(_ text: String) -> Data {
        return Data(text.utf8)
    }

    static func toText(_ value: Data) -> String {
        return String(decoding: value, as: UTF8.self)
    }

    static func isValidText(_ value: Data) -> Bool {
        return String(data: value, encoding: .utf8) != nil
    }

    static func toHex(_ value: Data) -> String {
        var out = [UInt8]()
        out.reserveCapacity(value.count * 2)
        for byte in value {
            out.append(hexDigits[Int(byte >> 4)])
            out.append(hexDigits[Int(byte & 0x0f)])
        }
        return String(decoding: out, as: UTF8.self)
    }

    static func isValidHex(_ text: String) -> Bool {
        let bytes = Array(text.utf8)
        if (bytes.count & 1) != 0 {
            return false
        }
        for byte in bytes {
            if hexNibble(byte) == 255 {
                return false
            }
        }
        return true
    }

    static func fromHex(_ text: String) -> Data {
        let bytes = Array(text.utf8)
        if bytes.isEmpty || (bytes.count & 1) != 0 {
            return Data()
        }
        var out = [UInt8]()
        out.reserveCapacity(bytes.count / 2)
        var i = 0
        while i < bytes.count {
            let hi = hexNibble(bytes[i])
            let lo = hexNibble(bytes[i + 1])
            if hi == 255 || lo == 255 {
                return Data()
            }
            out.append((hi << 4) | lo)
            i += 2
        }
        return Data(out)
    }

    static func toBase64(_ value: Data) -> String {
        return value.base64EncodedString()
    }

    static func isValidBase64(_ text: String) -> Bool {
        let bytes = Array(text.utf8)
        let len = bytes.count
        if len == 0 {
            return true
        }
        if (len & 3) != 0 {
            return false
        }
        var pad = 0
        if bytes[len - 1] == 61 {
            pad = 1
            if bytes[len - 2] == 61 {
                pad = 2
            }
        }
        let dataEnd = len - pad
        for i in 0..<dataEnd {
            let b = Int(bytes[i])
            if b >= 128 || base64Table[b] == 255 {
                return false
            }
        }
        if pad == 2 {
            let v1 = base64Table[Int(bytes[len - 3])]
            if (v1 & 0x0f) != 0 {
                return false
            }
        } else if pad == 1 {
            let v2 = base64Table[Int(bytes[len - 2])]
            if (v2 & 0x03) != 0 {
                return false
            }
        }
        return true
    }

    static func fromBase64(_ text: String) -> Data {
        if text.isEmpty || !isValidBase64(text) {
            return Data()
        }
        return Data(base64Encoded: text) ?? Data()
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
}
