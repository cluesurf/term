object log {
    private val contextStack: ThreadLocal<MutableList<Long>> =
        ThreadLocal.withInitial { mutableListOf<Long>() }

    fun writeInfo(message: String) { System.err.println(message) }
    fun writeWarn(message: String) { System.err.println(message) }
    fun writeError(message: String) { System.err.println(message) }
    fun writeDebug(message: String) { System.err.println(message) }

    fun writeLine(stream: String, message: String) {
        if (stream == "stdout") {
            kotlin.io.println(message)
        } else {
            System.err.println(message)
        }
    }

    fun flushStream() {
        System.out.flush()
        System.err.flush()
    }

    fun isBrowserEnvironment(): Boolean = false

    fun defaultLogMode(): String = "pretty"

    fun writeBrowserEvent(eventJson: String) { System.err.println(eventJson) }

    fun contextSlot(): Long {
        val stack = contextStack.get()
        return if (stack.isEmpty()) 0L else stack[stack.size - 1]
    }

    fun contextPush(slot: Long): Long {
        val stack = contextStack.get()
        val previous = if (stack.isEmpty()) 0L else stack[stack.size - 1]
        stack.add(slot)
        return previous
    }

    fun contextPop(previous: Long) {
        val stack = contextStack.get()
        if (stack.isNotEmpty()) {
            stack.removeAt(stack.size - 1)
        }
    }
}
