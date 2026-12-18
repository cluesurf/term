// Atomic integer runtime: a lock-guarded cell (Swift's standard library has no portable atomic integer without the
// Atomics package, and a lock gives the same observable atomicity). The opaque handle a seed atomic holds is this
// SeedAtomic. Reached only through the public atomic API.
import Foundation

final class SeedAtomic {
    private var value: Int
    private let lock = NSLock()
    init(_ initial: Int) { value = initial }
    func load() -> Int { lock.lock(); defer { lock.unlock() }; return value }
    func store(_ newValue: Int) { lock.lock(); value = newValue; lock.unlock() }
    func increase(_ delta: Int) -> Int {
        lock.lock(); defer { lock.unlock() }
        let (next, overflow) = value.addingReportingOverflow(delta)
        if overflow { fatalError("excess: atomic number past i64") }
        value = next
        return next
    }
    func swap(_ newValue: Int) -> Int {
        lock.lock(); defer { lock.unlock() }
        let previous = value
        value = newValue
        return previous
    }
    func cas(_ expected: Int, _ desired: Int) -> Int {
        lock.lock(); defer { lock.unlock() }
        let actual = value
        if actual == expected { value = desired }
        return actual
    }
}

enum atomic {
    static func make(_ initial: Int) -> SeedAtomic { SeedAtomic(initial) }
    static func load(_ cell: SeedAtomic) -> Int { cell.load() }
    static func store(_ cell: SeedAtomic, _ value: Int) { cell.store(value) }
    static func increase(_ cell: SeedAtomic, _ delta: Int) -> Int { cell.increase(delta) }
    static func swap(_ cell: SeedAtomic, _ value: Int) -> Int { cell.swap(value) }
    static func cas(_ cell: SeedAtomic, _ expected: Int, _ desired: Int) -> Int {
        cell.cas(expected, desired)
    }
    static func makeI64(_ initial: String) -> SeedAtomic {
        guard let parsed = Int(initial) else { fatalError("defect: invalid 64-bit integer") }
        return SeedAtomic(parsed)
    }
    static func loadI64(_ cell: SeedAtomic) -> String { String(cell.load()) }
    static func storeI64(_ cell: SeedAtomic, _ value: String) {
        guard let parsed = Int(value) else { fatalError("defect: invalid 64-bit integer") }
        cell.store(parsed)
    }
    static func increaseI64(_ cell: SeedAtomic, _ delta: String) -> String {
        guard let step = Int(delta) else { fatalError("defect: invalid 64-bit integer") }
        return String(cell.increase(step))
    }
}
