// Contiguous typed-array and BLAS/FFT kernels for Swift. Reached only through the public float/array API.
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

    static func dotFloat64(_ left: SeedList<Double>, _ right: SeedList<Double>) -> Double {
        let a = left.data
        let b = right.data
        let count = min(a.count, b.count)
        var sum0 = 0.0
        var sum1 = 0.0
        var sum2 = 0.0
        var sum3 = 0.0
        var index = 0
        while index + 4 <= count {
            sum0 = a[index].addingProduct(b[index], sum0)
            sum1 = a[index + 1].addingProduct(b[index + 1], sum1)
            sum2 = a[index + 2].addingProduct(b[index + 2], sum2)
            sum3 = a[index + 3].addingProduct(b[index + 3], sum3)
            index += 4
        }
        var total = (sum0 + sum1) + (sum2 + sum3)
        while index < count {
            total = a[index].addingProduct(b[index], total)
            index += 1
        }
        return total
    }

    static func gemmFloat64(
        _ left: SeedList<Double>,
        _ right: SeedList<Double>,
        _ leftRows: Int,
        _ innerSize: Int,
        _ rightColumns: Int
    ) -> SeedList<Double> {
        if leftRows <= 0 || rightColumns <= 0 {
            return SeedList<Double>([])
        }
        let a = left.data
        let b = right.data
        var c = [Double](repeating: 0.0, count: leftRows * rightColumns)
        var rowBlock = 0
        while rowBlock < leftRows {
            let rowEnd = min(rowBlock + 32, leftRows)
            var innerBlock = 0
            while innerBlock < innerSize {
                let innerEnd = min(innerBlock + 32, innerSize)
                var colBlock = 0
                while colBlock < rightColumns {
                    let colEnd = min(colBlock + 32, rightColumns)
                    for row in rowBlock..<rowEnd {
                        let aRow = row * innerSize
                        let cRow = row * rightColumns
                        for inner in innerBlock..<innerEnd {
                            let aVal = a[aRow + inner]
                            if aVal != 0.0 {
                                let bRow = inner * rightColumns
                                for col in colBlock..<colEnd {
                                    c[cRow + col] = aVal.addingProduct(b[bRow + col], c[cRow + col])
                                }
                            }
                        }
                    }
                    colBlock += 32
                }
                innerBlock += 32
            }
            rowBlock += 32
        }
        return SeedList<Double>(c)
    }

    static func gemvFloat64(
        _ values: SeedList<Double>,
        _ vector: SeedList<Double>,
        _ rows: Int,
        _ columns: Int
    ) -> SeedList<Double> {
        let a = values.data
        let x = vector.data
        var output: [Double] = []
        output.reserveCapacity(rows)
        for row in 0..<rows {
            let rowOffset = row * columns
            var sum0 = 0.0
            var sum1 = 0.0
            var sum2 = 0.0
            var sum3 = 0.0
            var col = 0
            while col + 4 <= columns {
                sum0 = a[rowOffset + col].addingProduct(x[col], sum0)
                sum1 = a[rowOffset + col + 1].addingProduct(x[col + 1], sum1)
                sum2 = a[rowOffset + col + 2].addingProduct(x[col + 2], sum2)
                sum3 = a[rowOffset + col + 3].addingProduct(x[col + 3], sum3)
                col += 4
            }
            var total = (sum0 + sum1) + (sum2 + sum3)
            while col < columns {
                total = a[rowOffset + col].addingProduct(x[col], total)
                col += 1
            }
            output.append(total)
        }
        return SeedList<Double>(output)
    }

    static func fftFloat64(_ realDock: Any, _ imaginaryDock: Any, _ isInverse: Bool) {
        let realBox = realDock as! SeedList<Double>
        let imagBox = imaginaryDock as! SeedList<Double>
        let count = min(realBox.data.count, imagBox.data.count)
        var j = 0
        if count > 1 {
            for i in 1..<count {
                var bit = count >> 1
                while (j & bit) != 0 {
                    j ^= bit
                    bit >>= 1
                }
                j ^= bit
                if i < j {
                    realBox.data.swapAt(i, j)
                    imagBox.data.swapAt(i, j)
                }
            }
        }
        let sign = isInverse ? 1.0 : -1.0
        var size = 2
        while size <= count {
            let half = size >> 1
            let angle = sign * (2.0 * Double.pi / Double(size))
            let stepReal = cos(angle)
            let stepImag = sin(angle)
            var start = 0
            while start < count {
                var twiddleReal = 1.0
                var twiddleImag = 0.0
                for offset in 0..<half {
                    let even = start + offset
                    let odd = even + half
                    let evenReal = realBox.data[even]
                    let evenImag = imagBox.data[even]
                    let oddReal = realBox.data[odd]
                    let oddImag = imagBox.data[odd]
                    let prodReal = oddReal * twiddleReal - oddImag * twiddleImag
                    let prodImag = oddReal * twiddleImag + oddImag * twiddleReal
                    realBox.data[odd] = evenReal - prodReal
                    imagBox.data[odd] = evenImag - prodImag
                    realBox.data[even] = evenReal + prodReal
                    imagBox.data[even] = evenImag + prodImag
                    let nextReal = twiddleReal * stepReal - twiddleImag * stepImag
                    twiddleImag = twiddleReal * stepImag + twiddleImag * stepReal
                    twiddleReal = nextReal
                }
                start += size
            }
            size <<= 1
        }
        if isInverse && count > 0 {
            let scale = 1.0 / Double(count)
            for i in 0..<count {
                realBox.data[i] *= scale
                imagBox.data[i] *= scale
            }
        }
    }
}
