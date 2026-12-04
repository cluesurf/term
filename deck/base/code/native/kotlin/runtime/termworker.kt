// Worker runtime for kotlin (ruling 1747): a worker is a Thread of its own, started for an entry the program marked
// `worker` and found by name through the compiler's `__termWorkerEntry` (compile/worker-dispatch.tree), whose closure
// is built and called on the worker thread and nowhere else. Its inbox and its outbox are two LinkedBlockingQueues of
// text, so the two sides share no Term value. The entry is synchronous and never touches `termLoop`, which stays the
// starter's.
//
// A starter's `receive` and `join` block, so each is HANDED BACK (`termLoop.handBack`,
// note/project/term/decision/001-native-work-hands-back-to-the-loop.md): the wait runs on the runtime's pool and the
// loop runs everything else meanwhile. Ending a worker puts a marker after every message sent before it. The worker's
// last message is its end marker, after every message it sent. A raise is read for its form (the exception carrier's
// `form`, by reflection, since a program that raises nothing has no carrier class), and anything else that ends the
// entry is a `defect`. `java.lang.Exception` is written out: a program's own `exception` form is a class `Exception`. A thread shares its process's heap, so
// a worker has no memory limit of its own. Reached only through the public worker API.
class TermWorker(val entry: String) {
    val inbox = java.util.concurrent.LinkedBlockingQueue<Any>()
    val outbox = java.util.concurrent.LinkedBlockingQueue<Any>()
    @Volatile var taken: String = ""
    @Volatile var ended: Boolean = false
    @Volatile var form: String = ""
    @Volatile var outcome: String? = null
    var thread: Thread? = null
}

// the worker thread's own side
class TermWorkerOwn(val worker: TermWorker) {
    var taken: String = ""
    var closed: Boolean = false
}

// a module binding each worker holds its own value of (ruling 1782, compile/worker-dispatch.tree
// kotlin-thread-local-let): `val x by TermThreadLocal { v }`. On a worker's thread the value is a ThreadLocal's, made
// from `initial` the first time that worker reads it. Anywhere else it is the program's one value, as a plain
// top-level property was, so a thread the runtime runs program code on (a server's handler) shares it as before
class TermThreadLocal<T>(private val initial: () -> T) {
    private val held: ThreadLocal<T> = ThreadLocal.withInitial(initial)
    private var made = false
    private var main: Any? = null

    @Suppress("UNCHECKED_CAST")
    operator fun getValue(owner: Any?, property: kotlin.reflect.KProperty<*>): T {
        if (termworker.inWorker()) return held.get()
        if (!made) {
            main = initial()
            made = true
        }
        return main as T
    }

    operator fun setValue(owner: Any?, property: kotlin.reflect.KProperty<*>, value: T) {
        if (termworker.inWorker()) {
            held.set(value)
            return
        }
        main = value
        made = true
    }
}

object TermWorkerClosed

object TermWorkerEnded

object termworker {
    private val own = ThreadLocal<TermWorkerOwn?>()

    // whether this thread is a worker's, which holds its own module state (TermThreadLocal)
    fun inWorker(): Boolean = own.get() != null

    private fun formOf(raised: Throwable): String {
        try {
            val form = raised.javaClass.getMethod("getForm").invoke(raised)
            if (form is String) return form
        } catch (_: java.lang.Exception) {
        }
        return "defect"
    }

    fun start(entry: String): TermWorker {
        val worker = TermWorker(entry)
        val thread = Thread(null, {
            own.set(TermWorkerOwn(worker))
            var form = ""
            try {
                val entered = __termWorkerEntry(entry)
                if (entered == null) form = "absence" else entered()
            } catch (raised: Throwable) {
                form = formOf(raised)
            }
            own.set(null)
            worker.form = form
            worker.outbox.put(TermWorkerEnded)
        }, "term-worker $entry", 1L shl 30)
        worker.thread = thread
        thread.isDaemon = true
        thread.start()
        return worker
    }

    fun post(target: TermWorker, message: String) {
        target.inbox.put(message)
    }

    fun close(target: TermWorker) {
        target.inbox.put(TermWorkerClosed)
    }

    // true once the worker sent a message, false once it ended with none left
    suspend fun take(source: TermWorker): Boolean {
        if (source.ended) return false
        return termLoop.handBack {
            val got = source.outbox.take()
            if (got === TermWorkerEnded) {
                source.ended = true
                false
            } else {
                source.taken = got as String
                true
            }
        }
    }

    fun taken(source: TermWorker): String = source.taken

    // the worker's outcome once its thread has ended: empty, or the form of what it raised
    suspend fun join(source: TermWorker): String {
        source.outcome?.let { return it }
        val running = source.thread
        if (running != null) termLoop.handBack { running.join() }
        val form = source.form
        source.outcome = form
        return form
    }

    // inside a worker: wait for the next message, true when there is one, false once the inbox closed or outside one
    fun ownTake(): Boolean {
        val mine = own.get() ?: return false
        if (mine.closed) return false
        val got = mine.worker.inbox.take()
        if (got === TermWorkerClosed) {
            mine.closed = true
            return false
        }
        mine.taken = got as String
        return true
    }

    fun ownTaken(): String = own.get()?.taken ?: ""

    fun ownPost(message: String) {
        own.get()?.worker?.outbox?.put(message)
    }
}
