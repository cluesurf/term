// Thin Kotlin exception downcast shim for `@term/base/error`.
// Label formatting and cycle checks run in pure Term (`@term/base/error/inspect`).
object error {
    fun readExceptionFlow(raised: TermException): MutableList<String> =
        raised.flow.toMutableList()

    fun exceptionBase(raised: TermException): Any = raised.base ?: Unit

    fun causePresent(value: Any?): Boolean = value != null && value !== Unit

    fun causeNext(value: Any?): Any = (value as? TermException)?.base ?: Unit

    fun causeSame(left: Any?, right: Any?): Boolean = left === right

    fun causeForm(value: Any?): String = (value as? TermException)?.form ?: ""

    fun causeNote(value: Any?): String =
        (value as? TermException)?.note ?: (value as? String) ?: ""
}
