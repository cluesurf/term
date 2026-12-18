// Rune (Unicode code point) predicates and case mapping over java.lang.Character.
// Reached only through the public rune API.
object rune {
    fun isLetter(code: Long): Boolean = Character.isLetter(code.toInt())

    fun isNumber(code: Long): Boolean {
        val kind = Character.getType(code.toInt())
        return kind == Character.DECIMAL_DIGIT_NUMBER.toInt() ||
            kind == Character.LETTER_NUMBER.toInt() ||
            kind == Character.OTHER_NUMBER.toInt()
    }

    fun isWhitespace(code: Long): Boolean = Character.isWhitespace(code.toInt())

    fun isUppercase(code: Long): Boolean = Character.isUpperCase(code.toInt())

    fun isLowercase(code: Long): Boolean = Character.isLowerCase(code.toInt())

    fun isAlphanumeric(code: Long): Boolean = Character.isLetterOrDigit(code.toInt())

    fun isControl(code: Long): Boolean = Character.isISOControl(code.toInt())

    fun toUppercase(code: Long): Long = Character.toUpperCase(code.toInt()).toLong()

    fun toLowercase(code: Long): Long = Character.toLowerCase(code.toInt()).toLong()
}
