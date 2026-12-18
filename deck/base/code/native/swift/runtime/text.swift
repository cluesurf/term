// Runtime text helpers for Swift. Reached only through the public text API.
enum text {
    static func codePointCount(_ input: String) -> Int {
        input.unicodeScalars.count
    }
}
