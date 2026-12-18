import Foundation

enum fmath {
    static func sqrt(_ v: Double) -> Double { return Foundation.sqrt(v) }
    static func floor(_ v: Double) -> Double { return Foundation.floor(v) }
    static func ceil(_ v: Double) -> Double { return Foundation.ceil(v) }
    static func round(_ v: Double) -> Double { return v.rounded() }
    static func pow(_ base: Double, _ exponent: Double) -> Double { return Foundation.pow(base, exponent) }
    static func abs(_ v: Double) -> Double { return Swift.abs(v) }
    static func sin(_ v: Double) -> Double { return Foundation.sin(v) }
    static func cos(_ v: Double) -> Double { return Foundation.cos(v) }
    static func tan(_ v: Double) -> Double { return Foundation.tan(v) }
    static func asin(_ v: Double) -> Double { return Foundation.asin(v) }
    static func acos(_ v: Double) -> Double { return Foundation.acos(v) }
    static func atan(_ v: Double) -> Double { return Foundation.atan(v) }
    static func atan2(_ y: Double, _ x: Double) -> Double { return Foundation.atan2(y, x) }
    static func toDecimal(_ v: Int) -> Double { return Double(v) }
    static func toNumber(_ v: Double) -> Int { return Int(v) }
    static func exp(_ v: Double) -> Double { return Foundation.exp(v) }
    static func log(_ v: Double) -> Double { return Foundation.log(v) }
    static func log2(_ v: Double) -> Double { return Foundation.log2(v) }
    static func log10(_ v: Double) -> Double { return Foundation.log10(v) }
    static func sinh(_ v: Double) -> Double { return Foundation.sinh(v) }
    static func cosh(_ v: Double) -> Double { return Foundation.cosh(v) }
    static func tanh(_ v: Double) -> Double { return Foundation.tanh(v) }
    static func trunc(_ v: Double) -> Double { return Foundation.trunc(v) }
    static func isNan(_ v: Double) -> Bool { return v.isNaN }
    static func isInfinite(_ v: Double) -> Bool { return v.isInfinite }
    static func isFinite(_ v: Double) -> Bool { return v.isFinite }
    static func hypot(_ x: Double, _ y: Double) -> Double { return Foundation.hypot(x, y) }
}
