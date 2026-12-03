// The code a program ends with once it ends by itself (@term/base process/ending, item 1779): node's process.exitCode.
// The JVM ends with 0 once its main thread has returned and no other thread that is not a daemon is left, so the first
// code kept starts one such thread. It waits for the main thread, and when the main returned without a raise (the main
// has printed the entry's answer), it ends the JVM with the code kept then. An exit the program calls, and the exit 1
// of a raise nothing caught, end the JVM while the main thread is still waiting or failing, so the waiting thread never
// acts. A raise the main rethrows is seen by the main thread's own handler, which then hands it on as before. Fully
// qualified (no top-level imports) so the file can be prepended as a runtime prelude. Reached only through the public
// process/ending API.
object endCode {
    // the code kept, -1 for none
    @Volatile var kept: Int = -1
    @Volatile var failed: Boolean = false
    private var hooked = false

    @Synchronized fun keep(code: Long) {
        kept = (code and 255L).toInt()
        if (hooked) return
        val main = Thread.getAllStackTraces().keys.firstOrNull { it.name == "main" } ?: return
        hooked = true
        val prior = main.uncaughtExceptionHandler
        main.setUncaughtExceptionHandler { thread, problem ->
            failed = true
            prior.uncaughtException(thread, problem)
        }
        val waiter = Thread {
            try {
                main.join()
            } catch (problem: InterruptedException) {
                return@Thread
            }
            if (failed || kept < 0) return@Thread
            System.out.flush()
            System.err.flush()
            kotlin.system.exitProcess(kept)
        }
        waiter.isDaemon = false
        waiter.name = "term-exit-code"
        waiter.start()
    }
}
