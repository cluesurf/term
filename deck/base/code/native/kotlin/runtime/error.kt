// Structured exception inspection and cause-chain traversal over Kotlin.
object error {
    fun readExceptionFlow(raised: TermException): MutableList<String> =
        raised.flow.toMutableList()

    fun exceptionSite(raised: TermException): Any = Unit

    fun exceptionBase(raised: TermException): Any = raised.base ?: Unit

    fun causePresent(value: Any?): Boolean = value != null && value !== Unit

    fun causeIsSome(value: Any?): Boolean = false

    fun causeNext(value: Any?): Any = (value as? TermException)?.base ?: Unit

    fun causeSame(left: Any?, right: Any?): Boolean = left === right

    fun causeLabel(value: Any?): String {
        if (value is TermException) {
            return if (value.form.isNotEmpty() && value.note.isNotEmpty()) {
                value.form + ": " + value.note
            } else if (value.note.isNotEmpty()) {
                value.note
            } else {
                value.form
            }
        }
        if (value is String) {
            return value
        }
        return ""
    }
}
