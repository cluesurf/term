import Foundation

// IEEE 754 64-bit and 32-bit big-endian float byte codecs and single-precision exactness check over Swift.
enum float64 {
    static func toBytes(_ value: Double) -> Data {
        return withUnsafeBytes(of: value.bitPattern.bigEndian) { bytes in Data(bytes) }
    }

    static func fromBytes(_ value: Data) -> Double {
        let pattern = value.prefix(8).reduce(UInt64(0)) { total, byte in
            (total << 8) | UInt64(byte)
        }
        return Double(bitPattern: pattern)
    }

    static func toSingleBytes(_ value: Double) -> Data {
        return withUnsafeBytes(of: Float(value).bitPattern.bigEndian) { bytes in Data(bytes) }
    }

    static func fromSingleBytes(_ value: Data) -> Double {
        let pattern = value.prefix(4).reduce(UInt32(0)) { total, byte in
            (total << 8) | UInt32(byte)
        }
        return Double(Float(bitPattern: pattern))
    }

    static func fitsSingle(_ value: Double) -> Bool {
        return Double(Float(value)) == value
    }
}
