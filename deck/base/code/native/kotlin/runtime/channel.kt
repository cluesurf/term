// Channel runtime: an unbounded buffer and a queue of waiting receivers with O(1) ArrayDeque queues
// and close semantics. `send` hands a value to the longest-waiting receiver, or buffers it; `receive`
// takes the oldest buffered value, returns closed once drained and closed, or SUSPENDS until a send
// or close arrives.
class TermDelivery(val ok: Boolean, val item: Any?)

class TermChannel {
    private class Waiter(val receiver: kotlin.coroutines.Continuation<TermDelivery>, val thread: Thread)

    private val buffer = java.util.ArrayDeque<Any>()
    private val waiting = java.util.ArrayDeque<Waiter>()
    private var closed = false

    fun send(item: Any): Boolean {
        val first = kotlin.synchronized(this) {
            if (closed) {
                return false
            }
            val next = waiting.pollFirst()
            if (next == null) {
                buffer.addLast(item)
            }
            next
        }

        if (first == null) {
            return true
        }
        val delivery = TermDelivery(true, item)
        if (first.thread === Thread.currentThread()) {
            first.receiver.resumeWith(Result.success(delivery))
        } else {
            termLoop.post { first.receiver.resumeWith(Result.success(delivery)) }
        }
        return true
    }

    suspend fun receive(): TermDelivery =
        kotlin.coroutines.suspendCoroutine { receiver ->
            val immediate = kotlin.synchronized(this) {
                val first = buffer.pollFirst()
                if (first != null) {
                    TermDelivery(true, first)
                } else if (closed) {
                    CLOSED_DELIVERY
                } else {
                    waiting.addLast(Waiter(receiver, Thread.currentThread()))
                    null
                }
            }

            if (immediate != null) {
                receiver.resumeWith(Result.success(immediate))
            }
        }

    fun tryReceive(): TermDelivery {
        val first = kotlin.synchronized(this) {
            buffer.pollFirst()
        }
        return if (first != null) TermDelivery(true, first) else CLOSED_DELIVERY
    }

    fun close() {
        val pending = kotlin.synchronized(this) {
            if (closed) {
                return
            }
            closed = true
            val list = java.util.ArrayList<Waiter>(waiting.size)
            while (true) {
                val next = waiting.pollFirst() ?: break
                list.add(next)
            }
            list
        }

        val current = Thread.currentThread()
        for (waiter in pending) {
            if (waiter.thread === current) {
                waiter.receiver.resumeWith(Result.success(CLOSED_DELIVERY))
            } else {
                termLoop.post { waiter.receiver.resumeWith(Result.success(CLOSED_DELIVERY)) }
            }
        }
    }

    fun isClosed(): Boolean = kotlin.synchronized(this) { closed }

    companion object {
        private val CLOSED_DELIVERY = TermDelivery(false, null)
    }
}

object channel {
    fun make(): TermChannel = TermChannel()

    suspend fun send(target: TermChannel, item: Any): Boolean = target.send(item)

    fun sendNow(target: TermChannel, item: Any): Boolean = target.send(item)

    suspend fun receive(source: TermChannel): TermDelivery = source.receive()

    fun tryReceive(source: TermChannel): TermDelivery = source.tryReceive()

    suspend fun close(target: TermChannel) {
        target.close()
    }

    fun isClosed(target: TermChannel): Boolean = target.isClosed()

    fun deliveryOk(delivery: TermDelivery): Boolean = delivery.ok

    fun deliveryItem(delivery: TermDelivery): Any = delivery.item!!
}
