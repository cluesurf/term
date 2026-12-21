// Contiguous typed-array storage primitives for Swift. Reached only through the public float/array API.
import Foundation

enum floatArray {
    static func makeFloat64(_ length: Int) -> Any {
        SeedList<Double>([Double](repeating: 0.0, count: length)) as Any
    }

    static func fromListFloat64(_ values: SeedList<Double>) -> Any {
        SeedList<Double>(values.data) as Any
    }

    static func toListFloat64(_ dock: Any) -> SeedList<Double> {
        SeedList<Double>((dock as! SeedList<Double>).data)
    }

    static func lengthFloat64(_ dock: Any) -> Int {
        (dock as! SeedList<Double>).data.count
    }

    static func getFloat64(_ dock: Any, _ index: Int) -> Double {
        (dock as! SeedList<Double>).data[index]
    }

    static func setFloat64(_ dock: Any, _ index: Int, _ value: Double) {
        (dock as! SeedList<Double>).storing(index, value)
    }

    static func makeInt32(_ length: Int) -> Any {
        SeedList<Int32>([Int32](repeating: 0, count: length)) as Any
    }

    static func fromListInt32(_ values: SeedList<Int>) -> Any {
        SeedList<Int32>(values.data.map { Int32($0) }) as Any
    }

    static func toListInt32(_ dock: Any) -> SeedList<Int> {
        SeedList<Int>((dock as! SeedList<Int32>).data.map { Int($0) })
    }

    static func lengthInt32(_ dock: Any) -> Int {
        (dock as! SeedList<Int32>).data.count
    }

    static func getInt32(_ dock: Any, _ index: Int) -> Int {
        Int((dock as! SeedList<Int32>).data[index])
    }

    static func setInt32(_ dock: Any, _ index: Int, _ value: Int) {
        (dock as! SeedList<Int32>).storing(index, Int32(value))
    }
}
