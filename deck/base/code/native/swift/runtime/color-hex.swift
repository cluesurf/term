// Hexadecimal RGB color formatting over Swift. Reached only through the public
// color/hex API.
import Foundation

enum colorHex {
    static func rgbToHex(_ red: Int, _ green: Int, _ blue: Int) -> String {
        return String(format: "#%02x%02x%02x", red, green, blue)
    }
}
