// Structured-concurrency runtime for kotlin. A job is a coroutine started at once on the caller's thread: it runs to its
// first wait, and the rest of it runs on the program's event loop (`fateLoop`) while its caller waits on something else,
// so two jobs that each wait wait at the same time, as on node. Every coroutine runs on that one loop, so a job's state
// is read and written by one thread. A raise inside `work` is caught and kept whole, so the job is `failed` and
// code/task.tree's `wait` raises the same exception. A cancelled job stops at its next wait (`SeedJobGate`). Every settle
// is a wait on the job's own state, woken when it changes, never a poll. Reached only through the public task API.
class SeedJob {
    var state: String = "running"
        private set
    var result: Any? = null
        private set
    var error: Throwable? = null
        private set
    private var nextWatcherId: Long = 0L
    private val watchers = LinkedHashMap<Long, () -> Unit>()

    // the job's outcome, once: a cancel that came first keeps the job cancelled
    fun settle(state: String, result: Any?, error: Throwable?) {
        if (this.state != "running") return
        this.state = state
        this.result = result
        this.error = error
        val woken = watchers.values.toList()
        watchers.clear()
        woken.forEach { it() }
    }

    // run `watch` once the job is no longer running: now if already settled,
    // otherwise returns a removable watcher token
    fun onSettled(watch: () -> Unit): Long? {
        if (state != "running") {
            watch()
            return null
        }
        val token = ++nextWatcherId
        watchers[token] = watch
        return token
    }

    // detach a previously registered watcher token in O(1)
    fun removeWatcher(token: Long) {
        watchers.remove(token)
    }
}

// the gate every wait of a job's work resumes through: once the job is cancelled a resume is dropped, so the work stops
// at its next wait and nothing after that wait runs
class SeedJobGate(val job: SeedJob) :
    kotlin.coroutines.AbstractCoroutineContextElement(kotlin.coroutines.ContinuationInterceptor),
    kotlin.coroutines.ContinuationInterceptor {
    override fun <T> interceptContinuation(continuation: kotlin.coroutines.Continuation<T>): kotlin.coroutines.Continuation<T> =
        object : kotlin.coroutines.Continuation<T> {
            override val context: kotlin.coroutines.CoroutineContext = continuation.context
            override fun resumeWith(result: Result<T>) {
                if (job.state != "cancelled") continuation.resumeWith(result)
            }
        }
}

object job {
    private fun snapshotUnique(jobs: MutableList<SeedJob>): List<SeedJob> {
        val unique = ArrayList<SeedJob>(jobs.size)
        val seen = LinkedHashSet<SeedJob>(jobs.size)
        for (item in jobs) {
            if (seen.add(item)) {
                unique.add(item)
            }
        }
        return unique
    }

    // `Any?`: the work's result is a generic `R`, which Kotlin lets be null
    fun spawn(work: suspend () -> Any?): SeedJob {
        val started = SeedJob()
        work.startCoroutine(object : kotlin.coroutines.Continuation<Any?> {
            override val context: kotlin.coroutines.CoroutineContext = SeedJobGate(started)
            override fun resumeWith(result: Result<Any?>) {
                result.fold({ started.settle("done", it, null) }, { started.settle("failed", null, it) })
            }
        })
        return started
    }

    suspend fun settle(job: SeedJob) {
        if (job.state != "running") return
        kotlin.coroutines.suspendCoroutine<Unit> { waiting ->
            val parentJob = (waiting.context[kotlin.coroutines.ContinuationInterceptor] as? SeedJobGate)?.job
            if (parentJob != null && parentJob.state == "cancelled") return@suspendCoroutine
            var woken = false
            var childToken: Long? = null
            var parentToken: Long? = null
            val detach = {
                childToken?.let { job.removeWatcher(it); childToken = null }
                parentToken?.let { parentJob?.removeWatcher(it); parentToken = null }
            }
            if (parentJob != null) {
                parentToken = parentJob.onSettled {
                    if (!woken && parentJob.state == "cancelled") {
                        woken = true
                        detach()
                    }
                }
            }
            if (!woken) {
                childToken = job.onSettled {
                    if (!woken) {
                        woken = true
                        detach()
                        waiting.resume(Unit)
                    }
                }
            }
        }
    }

    // true when the job stopped running before `milliseconds` passed
    suspend fun settleWithin(job: SeedJob, milliseconds: Long): Boolean {
        if (job.state == "running") {
            kotlin.coroutines.suspendCoroutine<Unit> { waiting ->
                val parentJob = (waiting.context[kotlin.coroutines.ContinuationInterceptor] as? SeedJobGate)?.job
                if (parentJob != null && parentJob.state == "cancelled") return@suspendCoroutine
                var woken = false
                var childToken: Long? = null
                var parentToken: Long? = null
                val detach = {
                    childToken?.let { job.removeWatcher(it); childToken = null }
                    parentToken?.let { parentJob?.removeWatcher(it); parentToken = null }
                }
                val wake = {
                    if (!woken) {
                        woken = true
                        detach()
                        waiting.resume(Unit)
                    }
                }
                if (parentJob != null) {
                    parentToken = parentJob.onSettled {
                        if (!woken && parentJob.state == "cancelled") {
                            woken = true
                            detach()
                        }
                    }
                }
                if (!woken) {
                    childToken = job.onSettled(wake)
                    if (!woken) {
                        fateLoop.after(milliseconds, wake)
                    }
                }
            }
        }
        return job.state != "running"
    }

    // every job stopped, or the first one failed or was cancelled
    suspend fun settleGroup(jobs: MutableList<SeedJob>) {
        val unique = snapshotUnique(jobs)
        if (unique.isEmpty() || unique.any { it.state == "failed" || it.state == "cancelled" }) return
        val running = unique.filter { it.state == "running" }
        if (running.isEmpty()) return
        kotlin.coroutines.suspendCoroutine<Unit> { waiting ->
            val parentJob = (waiting.context[kotlin.coroutines.ContinuationInterceptor] as? SeedJobGate)?.job
            if (parentJob != null && parentJob.state == "cancelled") return@suspendCoroutine
            var left = running.size
            var woken = false
            val registrations = ArrayList<Pair<SeedJob, Long>>(running.size)
            var parentToken: Long? = null
            val detachAll = {
                for (entry in registrations) {
                    entry.first.removeWatcher(entry.second)
                }
                registrations.clear()
                parentToken?.let { parentJob?.removeWatcher(it); parentToken = null }
            }
            if (parentJob != null) {
                parentToken = parentJob.onSettled {
                    if (!woken && parentJob.state == "cancelled") {
                        woken = true
                        detachAll()
                    }
                }
            }
            for (item in running) {
                if (woken) break
                val token = item.onSettled {
                    if (!woken) {
                        left--
                        if (item.state != "done" || left <= 0) {
                            woken = true
                            detachAll()
                            waiting.resume(Unit)
                        }
                    }
                }
                if (token != null) {
                    if (woken) {
                        item.removeWatcher(token)
                    } else {
                        registrations.add(Pair(item, token))
                    }
                }
            }
        }
    }

    // any one job stopped, for any reason
    suspend fun settleAny(jobs: MutableList<SeedJob>) {
        val unique = snapshotUnique(jobs)
        if (unique.isEmpty() || unique.any { it.state != "running" }) return
        kotlin.coroutines.suspendCoroutine<Unit> { waiting ->
            val parentJob = (waiting.context[kotlin.coroutines.ContinuationInterceptor] as? SeedJobGate)?.job
            if (parentJob != null && parentJob.state == "cancelled") return@suspendCoroutine
            var woken = false
            val registrations = ArrayList<Pair<SeedJob, Long>>(unique.size)
            var parentToken: Long? = null
            val detachAll = {
                for (entry in registrations) {
                    entry.first.removeWatcher(entry.second)
                }
                registrations.clear()
                parentToken?.let { parentJob?.removeWatcher(it); parentToken = null }
            }
            if (parentJob != null) {
                parentToken = parentJob.onSettled {
                    if (!woken && parentJob.state == "cancelled") {
                        woken = true
                        detachAll()
                    }
                }
            }
            for (item in unique) {
                if (woken) break
                val token = item.onSettled {
                    if (!woken) {
                        woken = true
                        detachAll()
                        waiting.resume(Unit)
                    }
                }
                if (token != null) {
                    if (woken) {
                        item.removeWatcher(token)
                    } else {
                        registrations.add(Pair(item, token))
                    }
                }
            }
        }
    }

    fun state(job: SeedJob): String = job.state

    fun result(job: SeedJob): Any = job.result ?: Unit

    // what a failed job raised, unchanged, so a typed exception reaches its waiter as itself
    fun rethrow(job: SeedJob): Any = throw job.error ?: IllegalStateException("job did not fail")

    fun cancel(job: SeedJob) = job.settle("cancelled", null, null)

    fun alive(job: SeedJob): Boolean = job.state == "running"
}
