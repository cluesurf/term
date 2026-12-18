// Runtime text helpers for Kotlin. Reached only through the public text API.
object text {
    fun codePointCount(input: String): Long =
        input.codePointCount(0, input.length).toLong()
}
