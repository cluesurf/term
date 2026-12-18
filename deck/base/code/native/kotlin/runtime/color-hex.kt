// Hexadecimal RGB color formatting over Kotlin. Reached only through the public
// color/hex API.
object colorHex {
    fun rgbToHex(red: Long, green: Long, blue: Long): String =
        String.format("#%02x%02x%02x", red, green, blue)
}
