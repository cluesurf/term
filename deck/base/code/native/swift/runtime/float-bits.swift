// IEEE 754 float64 word-level bit extraction and reconstruction over Swift.
enum floatBits {
    static func highWord(_ value: Double) -> Int {
        return Int(value.bitPattern >> 32)
    }

    static func lowWord(_ value: Double) -> Int {
        return Int(value.bitPattern & 0xffff_ffff)
    }

    static func fromWords(_ high: Int, _ low: Int) -> Double {
        let hi = UInt64(bitPattern: Int64(high)) & 0xffff_ffff
        let lo = UInt64(bitPattern: Int64(low)) & 0xffff_ffff
        return Double(bitPattern: (hi << 32) | lo)
    }
}
