// Rune (Unicode code point) predicates and case mapping over Swift's
// Character and Unicode.Scalar tables. Reached only through the public rune API.
enum rune {
    private static func scalar(from code: Int) -> Unicode.Scalar? {
        guard let value = UInt32(exactly: code) else {
            return nil
        }
        return Unicode.Scalar(value)
    }

    static func isLetter(_ code: Int) -> Bool {
        guard let scalar = scalar(from: code) else {
            return false
        }
        return Character(scalar).isLetter
    }

    static func isNumber(_ code: Int) -> Bool {
        guard let scalar = scalar(from: code) else {
            return false
        }
        return Character(scalar).isNumber
    }

    static func isWhitespace(_ code: Int) -> Bool {
        guard let scalar = scalar(from: code) else {
            return false
        }
        return Character(scalar).isWhitespace
    }

    static func isUppercase(_ code: Int) -> Bool {
        guard let scalar = scalar(from: code) else {
            return false
        }
        return Character(scalar).isUppercase
    }

    static func isLowercase(_ code: Int) -> Bool {
        guard let scalar = scalar(from: code) else {
            return false
        }
        return Character(scalar).isLowercase
    }

    static func isAlphanumeric(_ code: Int) -> Bool {
        guard let scalar = scalar(from: code) else {
            return false
        }
        let character = Character(scalar)
        return character.isLetter || character.isNumber
    }

    static func isControl(_ code: Int) -> Bool {
        guard let scalar = scalar(from: code) else {
            return false
        }
        return scalar.properties.generalCategory == .control
    }

    static func toUppercase(_ code: Int) -> Int {
        guard let scalar = scalar(from: code),
              let upper = Character(scalar).uppercased().unicodeScalars.first else {
            return code
        }
        return Int(upper.value)
    }

    static func toLowercase(_ code: Int) -> Int {
        guard let scalar = scalar(from: code),
              let lower = Character(scalar).lowercased().unicodeScalars.first else {
            return code
        }
        return Int(lower.value)
    }
}
