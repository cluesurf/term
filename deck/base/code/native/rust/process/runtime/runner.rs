// Subprocess runner over std::process::Command. Reached only through @fate/base/process/run.
mod runner {
    #[derive(Clone)]
    pub struct RawRunResult {
        pub code: i64,
        pub output: String,
        pub error: String,
        pub signal: i64,
    }

    pub fn result_code(raw: RawRunResult) -> i64 { raw.code }
    pub fn result_output(raw: RawRunResult) -> String { raw.output }
    pub fn result_error(raw: RawRunResult) -> String { raw.error }
    pub fn result_signal(raw: RawRunResult) -> i64 { raw.signal }

    type Environment = std::rc::Rc<std::cell::RefCell<crate::TermMap<String, String>>>;

    fn shaped(
        command: &str,
        argument_list: &std::rc::Rc<std::cell::RefCell<Vec<String>>>,
        directory: &str,
        environment: &Environment,
        group: bool,
        clear_environment: bool,
    ) -> std::process::Command {
        let mut shaped = std::process::Command::new(command);
        shaped.args(argument_list.borrow().iter());
        if !directory.is_empty() {
            shaped.current_dir(directory);
        }
        if clear_environment {
            shaped.env_clear();
        }
        for (name, value) in environment.borrow().iter() {
            shaped.env(name.as_str(), value.as_str());
        }
        #[cfg(unix)]
        if group {
            use std::os::unix::process::CommandExt;
            shaped.process_group(0);
        }
        #[cfg(not(unix))]
        let _ = group;
        shaped
    }

    // the exit code a status answers and its signal: a signal death is 128 plus the signal, an exit by itself is its
    // own code and signal 0
    fn finished(status: std::process::ExitStatus) -> (i64, i64) {
        #[cfg(unix)]
        {
            use std::os::unix::process::ExitStatusExt;
            if let Some(signal) = status.signal() {
                return (128 + signal as i64, signal as i64);
            }
        }
        (status.code().unwrap_or(0) as i64, 0)
    }

    fn answered(out: std::process::Output) -> RawRunResult {
        let (code, signal) = finished(out.status);
        RawRunResult {
            code,
            output: String::from_utf8_lossy(&out.stdout).to_string(),
            error: String::from_utf8_lossy(&out.stderr).to_string(),
            signal,
        }
    }

    fn refused(cause: std::io::Error) -> RawRunResult {
        RawRunResult { code: -1, output: String::new(), error: cause.to_string(), signal: 0 }
    }

    // a signal sent to the child, or to its whole group when it leads one, with no crate (the numbers are the same on
    // macOS and Linux: SIGKILL 9, SIGTERM 15). Off unix only the kill there is
    #[cfg(unix)]
    fn signal_child(child: &mut std::process::Child, signum: i32, group: bool) {
        extern "C" {
            fn kill(pid: i32, signum: i32) -> i32;
        }
        let pid = child.id() as i32;
        unsafe { kill(if group { -pid } else { pid }, signum) };
    }

    #[cfg(not(unix))]
    fn signal_child(child: &mut std::process::Child, _signum: i32, _group: bool) {
        let _ = child.kill();
    }

    // wait for `child` by a poll of `try_wait`, `pause` milliseconds apart, calling `each` with its pid on every turn.
    // With a `limit` above 0 the child (its group, with `group`) is sent TERM once `limit` milliseconds have passed and
    // KILL 2000 ms after that. The status (none when the wait failed) and whether the limit ended it
    fn wait_limited(
        child: &mut std::process::Child,
        limit: i64,
        pause: u64,
        group: bool,
        each: &mut dyn FnMut(u32),
    ) -> (Option<std::process::ExitStatus>, bool) {
        let start = std::time::Instant::now();
        let deadline = std::time::Duration::from_millis(limit.max(0) as u64);
        let mut termed: Option<std::time::Instant> = None;
        let mut killed = false;
        loop {
            match child.try_wait() {
                Ok(Some(status)) => return (Some(status), termed.is_some()),
                Ok(None) => {
                    each(child.id());
                    if limit > 0 {
                        match termed {
                            None => {
                                if start.elapsed() >= deadline {
                                    signal_child(child, 15, group);
                                    termed = Some(std::time::Instant::now());
                                }
                            }
                            Some(at) => {
                                if !killed && at.elapsed() >= std::time::Duration::from_millis(2000) {
                                    signal_child(child, 9, group);
                                    killed = true;
                                }
                            }
                        }
                    }
                    std::thread::sleep(std::time::Duration::from_millis(pause));
                }
                Err(_) => return (None, termed.is_some()),
            }
        }
    }

    // a stream read to its end on a thread of its own, into a buffer the caller can read at any time
    fn reading<R: std::io::Read + Send + 'static>(
        mut from: R,
    ) -> (std::sync::Arc<std::sync::Mutex<Vec<u8>>>, std::thread::JoinHandle<()>) {
        let kept = std::sync::Arc::new(std::sync::Mutex::new(Vec::new()));
        let into = kept.clone();
        let handle = std::thread::spawn(move || {
            let mut chunk = [0u8; 8192];
            loop {
                match from.read(&mut chunk) {
                    Ok(0) | Err(_) => break,
                    Ok(count) => {
                        if let Ok(mut held) = into.lock() {
                            held.extend_from_slice(&chunk[..count]);
                        }
                    }
                }
            }
        });
        (kept, handle)
    }

    fn read_text(kept: &std::sync::Arc<std::sync::Mutex<Vec<u8>>>) -> String {
        match kept.lock() {
            Ok(held) => String::from_utf8_lossy(&held).to_string(),
            Err(_) => String::new(),
        }
    }

    // write `input` to `stdin` on a dedicated writer thread so writing a large payload while the child fills stdout or
    // stderr never deadlocks, and a child ignoring stdin under a limit cannot stall the deadline
    fn feed_stdin(stdin: Option<std::process::ChildStdin>, input: Option<String>) {
        use std::io::Write;
        if let (Some(mut stdin), Some(text)) = (stdin, input) {
            if !text.is_empty() {
                let _ = std::thread::spawn(move || {
                    let _ = stdin.write_all(text.as_bytes());
                });
            }
        }
    }

    // a captured run under a limit above 0: stdout and stderr each read on a thread, stdin written on a thread, the
    // child waited by a poll and ended at the limit, and the answer taken once both readers are done or 500 ms after
    // the exit (a grandchild may hold a pipe). Code -2 when the limit ended it
    fn captured_limited(mut shaped: std::process::Command, input: Option<String>, limit: i64, group: bool) -> RawRunResult {
        let spawned = shaped
            .stdin(if input.is_some() { std::process::Stdio::piped() } else { std::process::Stdio::null() })
            .stdout(std::process::Stdio::piped())
            .stderr(std::process::Stdio::piped())
            .spawn();
        let mut child = match spawned {
            Ok(child) => child,
            Err(cause) => return refused(cause),
        };
        let (output, output_reader) = match child.stdout.take() {
            Some(stream) => reading(stream),
            None => reading(std::io::empty()),
        };
        let (error, error_reader) = match child.stderr.take() {
            Some(stream) => reading(stream),
            None => reading(std::io::empty()),
        };
        feed_stdin(child.stdin.take(), input);
        let (status, ended) = wait_limited(&mut child, limit, 10, group, &mut |_| {});
        let drained = std::time::Instant::now();
        while !(output_reader.is_finished() && error_reader.is_finished())
            && drained.elapsed() < std::time::Duration::from_millis(500)
        {
            std::thread::sleep(std::time::Duration::from_millis(5));
        }
        let (code, signal) = match status {
            _ if ended => (-2, 0),
            Some(status) => finished(status),
            None => (-1, 0),
        };
        RawRunResult { code, output: read_text(&output), error: read_text(&error), signal }
    }

    pub async fn run(
        command: String,
        argument_list: std::rc::Rc<std::cell::RefCell<Vec<String>>>,
        directory: String,
        environment: Environment,
        limit: i64,
        group: bool,
        clear_environment: bool,
    ) -> RawRunResult {
        let mut cmd = shaped(&command, &argument_list, &directory, &environment, group, clear_environment);
        crate::__term_hand_back(move || {
            if limit > 0 {
                return captured_limited(cmd, None, limit, group);
            }
            match cmd.output() {
                Ok(out) => answered(out),
                Err(cause) => refused(cause),
            }
        })
        .await
    }

    // The signals an attached child waits through, as system(3) handles them, with no crate: INT and QUIT ignored (the
    // terminal sends them to the whole foreground group, so the child gets each itself), TERM and HUP recorded in
    // `ARRIVED` and passed on to the child by the poll. The numbers are the same on macOS and Linux: SIGHUP 1, SIGINT 2,
    // SIGQUIT 3, SIGTERM 15. Installed AFTER the spawn, so the child, which exec has already run when `spawn` returns,
    // keeps the default dispositions (an ignored signal would survive the exec). The dispositions in force before
    // (`signal.tree`'s own handlers when its watch is on) come back when the child is gone.
    #[cfg(unix)]
    mod passing {
        use std::sync::atomic::{AtomicU32, Ordering};

        // one bit per signal number that arrived and has not been passed on
        static ARRIVED: AtomicU32 = AtomicU32::new(0);

        const IGNORED: [i32; 2] = [2, 3];
        const PASSED: [i32; 2] = [1, 15];
        // `signal` answers this for a handler it could not set
        const FAILED: usize = usize::MAX;
        const DEFAULT: usize = 0;
        const IGNORE: usize = 1;

        extern "C" {
            fn signal(signum: i32, handler: usize) -> usize;
            fn siginterrupt(signum: i32, flag: i32) -> i32;
            fn kill(pid: i32, signum: i32) -> i32;
        }

        extern "C" fn notice(signum: i32) {
            ARRIVED.fetch_or(1 << signum, Ordering::SeqCst);
        }

        // the dispositions before: a signal and the handler it had
        pub struct Held {
            before: Vec<(i32, usize)>,
        }

        pub fn hold() -> Held {
            ARRIVED.store(0, Ordering::SeqCst);
            let mut before = Vec::new();
            for signum in IGNORED {
                before.push((signum, unsafe { signal(signum, IGNORE) }));
            }
            for signum in PASSED {
                before.push((signum, unsafe { signal(signum, notice as *const () as usize) }));
            }
            Held { before }
        }

        // send the child each signal that arrived since the last call
        pub fn pass(child: u32) {
            let arrived = ARRIVED.swap(0, Ordering::SeqCst);
            for signum in PASSED {
                if arrived & (1 << signum) != 0 {
                    unsafe { kill(child as i32, signum) };
                }
            }
        }

        // put each disposition back. A handler of the program's own (`signal.tree`'s) read a blocked terminal as an
        // interrupted call, so it gets the flag back that `signal` takes off
        pub fn release(held: Held) {
            for (signum, handler) in held.before {
                if handler == FAILED {
                    continue;
                }
                unsafe {
                    signal(signum, handler);
                    if handler != DEFAULT && handler != IGNORE {
                        siginterrupt(signum, 1);
                    }
                }
            }
        }
    }

    #[cfg(not(unix))]
    mod passing {
        pub struct Held;
        pub fn hold() -> Held { Held }
        pub fn pass(_child: u32) {}
        pub fn release(_held: Held) {}
    }

    pub async fn attached(
        command: String,
        argument_list: std::rc::Rc<std::cell::RefCell<Vec<String>>>,
        directory: String,
        environment: Environment,
        limit: i64,
        clear_environment: bool,
    ) -> i64 {
        let mut cmd = shaped(&command, &argument_list, &directory, &environment, false, clear_environment);
        crate::__term_hand_back(move || {
            let mut child = match cmd.spawn() {
                Ok(child) => child,
                Err(_) => return -1,
            };
            let held = passing::hold();
            let (status, ended) = wait_limited(&mut child, limit, 5, false, &mut |pid| passing::pass(pid));
            passing::release(held);
            match status {
                _ if ended => -2,
                Some(status) => finished(status).0,
                None => -1,
            }
        })
        .await
    }

    pub async fn with_input(
        command: String,
        argument_list: std::rc::Rc<std::cell::RefCell<Vec<String>>>,
        input: String,
        directory: String,
        environment: Environment,
        limit: i64,
        group: bool,
        clear_environment: bool,
    ) -> RawRunResult {
        let mut cmd = shaped(&command, &argument_list, &directory, &environment, group, clear_environment);
        crate::__term_hand_back(move || {
            if limit > 0 {
                return captured_limited(cmd, Some(input), limit, group);
            }
            let spawned = cmd
                .stdin(std::process::Stdio::piped())
                .stdout(std::process::Stdio::piped())
                .stderr(std::process::Stdio::piped())
                .spawn();
            let mut child = match spawned {
                Ok(child) => child,
                Err(cause) => return refused(cause),
            };
            feed_stdin(child.stdin.take(), Some(input));
            match child.wait_with_output() {
                Ok(out) => answered(out),
                Err(cause) => refused(cause),
            }
        })
        .await
    }
}
