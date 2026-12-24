// Hardware 128-bit SIMD runtime over Swift (`SIMD4<Float>`, `SIMD2<Double>`, `SIMD4<Int32>`, `SIMD16<UInt8>`).
// Reached only through the public `@fate/base/simd` API.
enum simd {
    static func f32x4Splat(_ value: Double) -> SIMD4<Float> { SIMD4<Float>(repeating: Float(value)) }
    static func f32x4FromLanes(_ lane0: Double, _ lane1: Double, _ lane2: Double, _ lane3: Double) -> SIMD4<Float> {
        SIMD4<Float>(Float(lane0), Float(lane1), Float(lane2), Float(lane3))
    }
    static func f32x4Lane(_ vector: SIMD4<Float>, _ index: Int) -> Double {
        (index >= 0 && index < 4) ? Double(vector[index]) : 0.0
    }
    static func f32x4WithLane(_ vector: SIMD4<Float>, _ index: Int, _ value: Double) -> SIMD4<Float> {
        var out = vector
        if index >= 0 && index < 4 { out[index] = Float(value) }
        return out
    }
    static func f32x4Add(_ left: SIMD4<Float>, _ right: SIMD4<Float>) -> SIMD4<Float> { left + right }
    static func f32x4Subtract(_ left: SIMD4<Float>, _ right: SIMD4<Float>) -> SIMD4<Float> { left - right }
    static func f32x4Multiply(_ left: SIMD4<Float>, _ right: SIMD4<Float>) -> SIMD4<Float> { left * right }
    static func f32x4Divide(_ left: SIMD4<Float>, _ right: SIMD4<Float>) -> SIMD4<Float> { left / right }
    static func f32x4FusedMultiplyAdd(_ left: SIMD4<Float>, _ factor: SIMD4<Float>, _ addend: SIMD4<Float>) -> SIMD4<Float> {
        addend.addingProduct(left, factor)
    }
    static func f32x4Minimum(_ left: SIMD4<Float>, _ right: SIMD4<Float>) -> SIMD4<Float> { pointwiseMin(left, right) }
    static func f32x4Maximum(_ left: SIMD4<Float>, _ right: SIMD4<Float>) -> SIMD4<Float> { pointwiseMax(left, right) }
    static func f32x4HorizontalSum(_ vector: SIMD4<Float>) -> Double { Double(vector.sum()) }
    static func f32x4Dot(_ left: SIMD4<Float>, _ right: SIMD4<Float>) -> Double { Double((left * right).sum()) }
    static func f32x4EqualMask(_ left: SIMD4<Float>, _ right: SIMD4<Float>) -> Int {
        var mask = 0
        for i in 0..<4 { if left[i] == right[i] { mask |= (1 << i) } }
        return mask
    }
    static func f32x4GreaterMask(_ left: SIMD4<Float>, _ right: SIMD4<Float>) -> Int {
        var mask = 0
        for i in 0..<4 { if left[i] > right[i] { mask |= (1 << i) } }
        return mask
    }
    static func f32x4LessMask(_ left: SIMD4<Float>, _ right: SIMD4<Float>) -> Int {
        var mask = 0
        for i in 0..<4 { if left[i] < right[i] { mask |= (1 << i) } }
        return mask
    }

    static func f64x2Splat(_ value: Double) -> SIMD2<Double> { SIMD2<Double>(repeating: value) }
    static func f64x2FromLanes(_ lane0: Double, _ lane1: Double) -> SIMD2<Double> { SIMD2<Double>(lane0, lane1) }
    static func f64x2Lane(_ vector: SIMD2<Double>, _ index: Int) -> Double {
        (index >= 0 && index < 2) ? vector[index] : 0.0
    }
    static func f64x2WithLane(_ vector: SIMD2<Double>, _ index: Int, _ value: Double) -> SIMD2<Double> {
        var out = vector
        if index >= 0 && index < 2 { out[index] = value }
        return out
    }
    static func f64x2Add(_ left: SIMD2<Double>, _ right: SIMD2<Double>) -> SIMD2<Double> { left + right }
    static func f64x2Subtract(_ left: SIMD2<Double>, _ right: SIMD2<Double>) -> SIMD2<Double> { left - right }
    static func f64x2Multiply(_ left: SIMD2<Double>, _ right: SIMD2<Double>) -> SIMD2<Double> { left * right }
    static func f64x2Divide(_ left: SIMD2<Double>, _ right: SIMD2<Double>) -> SIMD2<Double> { left / right }
    static func f64x2FusedMultiplyAdd(_ left: SIMD2<Double>, _ factor: SIMD2<Double>, _ addend: SIMD2<Double>) -> SIMD2<Double> {
        addend.addingProduct(left, factor)
    }
    static func f64x2Minimum(_ left: SIMD2<Double>, _ right: SIMD2<Double>) -> SIMD2<Double> { pointwiseMin(left, right) }
    static func f64x2Maximum(_ left: SIMD2<Double>, _ right: SIMD2<Double>) -> SIMD2<Double> { pointwiseMax(left, right) }
    static func f64x2HorizontalSum(_ vector: SIMD2<Double>) -> Double { vector.sum() }
    static func f64x2Dot(_ left: SIMD2<Double>, _ right: SIMD2<Double>) -> Double { (left * right).sum() }
    static func f64x2EqualMask(_ left: SIMD2<Double>, _ right: SIMD2<Double>) -> Int {
        (left[0] == right[0] ? 1 : 0) | (left[1] == right[1] ? 2 : 0)
    }
    static func f64x2GreaterMask(_ left: SIMD2<Double>, _ right: SIMD2<Double>) -> Int {
        (left[0] > right[0] ? 1 : 0) | (left[1] > right[1] ? 2 : 0)
    }
    static func f64x2LessMask(_ left: SIMD2<Double>, _ right: SIMD2<Double>) -> Int {
        (left[0] < right[0] ? 1 : 0) | (left[1] < right[1] ? 2 : 0)
    }

    static func i32x4Splat(_ value: Int) -> SIMD4<Int32> { SIMD4<Int32>(repeating: Int32(truncatingIfNeeded: value)) }
    static func i32x4FromLanes(_ lane0: Int, _ lane1: Int, _ lane2: Int, _ lane3: Int) -> SIMD4<Int32> {
        SIMD4<Int32>(
            Int32(truncatingIfNeeded: lane0),
            Int32(truncatingIfNeeded: lane1),
            Int32(truncatingIfNeeded: lane2),
            Int32(truncatingIfNeeded: lane3)
        )
    }
    static func i32x4Lane(_ vector: SIMD4<Int32>, _ index: Int) -> Int {
        (index >= 0 && index < 4) ? Int(vector[index]) : 0
    }
    static func i32x4WithLane(_ vector: SIMD4<Int32>, _ index: Int, _ value: Int) -> SIMD4<Int32> {
        var out = vector
        if index >= 0 && index < 4 { out[index] = Int32(truncatingIfNeeded: value) }
        return out
    }
    static func i32x4Add(_ left: SIMD4<Int32>, _ right: SIMD4<Int32>) -> SIMD4<Int32> { left &+ right }
    static func i32x4Subtract(_ left: SIMD4<Int32>, _ right: SIMD4<Int32>) -> SIMD4<Int32> { left &- right }
    static func i32x4Multiply(_ left: SIMD4<Int32>, _ right: SIMD4<Int32>) -> SIMD4<Int32> { left &* right }
    static func i32x4Divide(_ left: SIMD4<Int32>, _ right: SIMD4<Int32>) -> SIMD4<Int32> {
        var out = SIMD4<Int32>()
        for i in 0..<4 { out[i] = right[i] == 0 ? 0 : (left[i] / right[i]) }
        return out
    }
    static func i32x4FusedMultiplyAdd(_ left: SIMD4<Int32>, _ factor: SIMD4<Int32>, _ addend: SIMD4<Int32>) -> SIMD4<Int32> {
        (left &* factor) &+ addend
    }
    static func i32x4Minimum(_ left: SIMD4<Int32>, _ right: SIMD4<Int32>) -> SIMD4<Int32> { pointwiseMin(left, right) }
    static func i32x4Maximum(_ left: SIMD4<Int32>, _ right: SIMD4<Int32>) -> SIMD4<Int32> { pointwiseMax(left, right) }
    static func i32x4HorizontalSum(_ vector: SIMD4<Int32>) -> Int {
        Int((vector[0] &+ vector[1]) &+ (vector[2] &+ vector[3]))
    }
    static func i32x4Dot(_ left: SIMD4<Int32>, _ right: SIMD4<Int32>) -> Int {
        let p = left &* right
        return Int((p[0] &+ p[1]) &+ (p[2] &+ p[3]))
    }
    static func i32x4BitAnd(_ left: SIMD4<Int32>, _ right: SIMD4<Int32>) -> SIMD4<Int32> { left & right }
    static func i32x4BitOr(_ left: SIMD4<Int32>, _ right: SIMD4<Int32>) -> SIMD4<Int32> { left | right }
    static func i32x4BitXor(_ left: SIMD4<Int32>, _ right: SIMD4<Int32>) -> SIMD4<Int32> { left ^ right }
    static func i32x4BitNot(_ vector: SIMD4<Int32>) -> SIMD4<Int32> { ~vector }
    static func i32x4EqualMask(_ left: SIMD4<Int32>, _ right: SIMD4<Int32>) -> Int {
        var mask = 0
        for i in 0..<4 { if left[i] == right[i] { mask |= (1 << i) } }
        return mask
    }
    static func i32x4GreaterMask(_ left: SIMD4<Int32>, _ right: SIMD4<Int32>) -> Int {
        var mask = 0
        for i in 0..<4 { if left[i] > right[i] { mask |= (1 << i) } }
        return mask
    }
    static func i32x4LessMask(_ left: SIMD4<Int32>, _ right: SIMD4<Int32>) -> Int {
        var mask = 0
        for i in 0..<4 { if left[i] < right[i] { mask |= (1 << i) } }
        return mask
    }

    static func u8x16Splat(_ value: Int) -> SIMD16<UInt8> { SIMD16<UInt8>(repeating: UInt8(value & 255)) }
    static func u8x16FromQuads(_ quad0: Int, _ quad1: Int, _ quad2: Int, _ quad3: Int) -> SIMD16<UInt8> {
        SIMD16<UInt8>(
            UInt8(quad0 & 255), UInt8((quad0 >> 8) & 255), UInt8((quad0 >> 16) & 255), UInt8((quad0 >> 24) & 255),
            UInt8(quad1 & 255), UInt8((quad1 >> 8) & 255), UInt8((quad1 >> 16) & 255), UInt8((quad1 >> 24) & 255),
            UInt8(quad2 & 255), UInt8((quad2 >> 8) & 255), UInt8((quad2 >> 16) & 255), UInt8((quad2 >> 24) & 255),
            UInt8(quad3 & 255), UInt8((quad3 >> 8) & 255), UInt8((quad3 >> 16) & 255), UInt8((quad3 >> 24) & 255)
        )
    }
    static func u8x16Lane(_ vector: SIMD16<UInt8>, _ index: Int) -> Int {
        (index >= 0 && index < 16) ? Int(vector[index]) : 0
    }
    static func u8x16WithLane(_ vector: SIMD16<UInt8>, _ index: Int, _ value: Int) -> SIMD16<UInt8> {
        var out = vector
        if index >= 0 && index < 16 { out[index] = UInt8(value & 255) }
        return out
    }
    static func u8x16Add(_ left: SIMD16<UInt8>, _ right: SIMD16<UInt8>) -> SIMD16<UInt8> { left &+ right }
    static func u8x16Subtract(_ left: SIMD16<UInt8>, _ right: SIMD16<UInt8>) -> SIMD16<UInt8> { left &- right }
    static func u8x16Multiply(_ left: SIMD16<UInt8>, _ right: SIMD16<UInt8>) -> SIMD16<UInt8> { left &* right }
    static func u8x16Minimum(_ left: SIMD16<UInt8>, _ right: SIMD16<UInt8>) -> SIMD16<UInt8> { pointwiseMin(left, right) }
    static func u8x16Maximum(_ left: SIMD16<UInt8>, _ right: SIMD16<UInt8>) -> SIMD16<UInt8> { pointwiseMax(left, right) }
    static func u8x16HorizontalSum(_ vector: SIMD16<UInt8>) -> Int {
        var total = 0
        for i in 0..<16 { total += Int(vector[i]) }
        return total
    }
    static func u8x16BitAnd(_ left: SIMD16<UInt8>, _ right: SIMD16<UInt8>) -> SIMD16<UInt8> { left & right }
    static func u8x16BitOr(_ left: SIMD16<UInt8>, _ right: SIMD16<UInt8>) -> SIMD16<UInt8> { left | right }
    static func u8x16BitXor(_ left: SIMD16<UInt8>, _ right: SIMD16<UInt8>) -> SIMD16<UInt8> { left ^ right }
    static func u8x16BitNot(_ vector: SIMD16<UInt8>) -> SIMD16<UInt8> { ~vector }
    static func u8x16EqualMask(_ left: SIMD16<UInt8>, _ right: SIMD16<UInt8>) -> Int {
        var mask = 0
        for i in 0..<16 { if left[i] == right[i] { mask |= (1 << i) } }
        return mask
    }
    static func u8x16GreaterMask(_ left: SIMD16<UInt8>, _ right: SIMD16<UInt8>) -> Int {
        var mask = 0
        for i in 0..<16 { if left[i] > right[i] { mask |= (1 << i) } }
        return mask
    }
    static func u8x16LessMask(_ left: SIMD16<UInt8>, _ right: SIMD16<UInt8>) -> Int {
        var mask = 0
        for i in 0..<16 { if left[i] < right[i] { mask |= (1 << i) } }
        return mask
    }
}
