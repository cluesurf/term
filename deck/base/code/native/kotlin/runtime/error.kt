// Thin Kotlin exception downcast shim for `@fate/base/error`.
// Label formatting and cycle checks run in pure Term (`@fate/base/error/inspect`).
object error {
    fun readExceptionFlow(raised: FateException): MutableList<String> =
        raised.flow.toMutableList()

    fun exceptionBase(raised: FateException): Any = raised.base ?: Unit

    fun causePresent(value: Any?): Boolean = value != null && value !== Unit

    fun causeNext(value: Any?): Any = (value as? FateException)?.base ?: Unit

    fun causeSame(left: Any?, right: Any?): Boolean = left === right

    fun causeForm(value: Any?): String = (value as? FateException)?.form ?: ""

    fun causeNote(value: Any?): String =
        (value as? FateException)?.note ?: (value as? String) ?: ""
}
