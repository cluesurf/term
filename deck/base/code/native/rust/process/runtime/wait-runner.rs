// Blocking subprocess runner over std::process::Command: the command run to its end, `input` written to its standard
// input on a thread of its own (so a child that writes before it reads never waits on this one) and then closed, both
// outputs gathered at once by `wait_with_output`, as raw octets. A child a signal ended answers code 128 plus the
// signal's number and `signal` that number; one that exited by itself answers its code and signal 0. A start refused
// (a command or a directory that is not there) answers code -1 with node's words for it in `error`,
// `spawn <command> <code>`, the code the errno's name as libuv gives it (ruling 1705 3A). Reached only through the
// public process/run-wait API.
mod wait_runner {
    #[derive(Clone)]
    pub struct RawWaitResult {
        pub code: i64,
        pub output: Vec<u8>,
        pub error: Vec<u8>,
        pub signal: i64,
    }

    pub fn result_code(raw: RawWaitResult) -> i64 { raw.code }
    pub fn result_output(raw: RawWaitResult) -> Vec<u8> { raw.output }
    pub fn result_error(raw: RawWaitResult) -> Vec<u8> { raw.error }
    pub fn result_signal(raw: RawWaitResult) -> i64 { raw.signal }

    type Environment = std::rc::Rc<std::cell::RefCell<crate::TermMap<String, String>>>;

    // the errno name libuv gives a refused start, so the words are node's on every backend. A number with no name
    // here reads UNKNOWN
    fn refusal_code(cause: &std::io::Error) -> &'static str {
        match cause.raw_os_error() {
            Some(1) => "EPERM",
            Some(2) => "ENOENT",
            Some(7) => "E2BIG",
            Some(8) => "ENOEXEC",
            Some(12) => "ENOMEM",
            Some(13) => "EACCES",
            Some(20) => "ENOTDIR",
            Some(21) => "EISDIR",
            Some(24) => "EMFILE",
            Some(26) => "ETXTBSY",
            #[cfg(target_os = "macos")]
            Some(35) => "EAGAIN",
            #[cfg(target_os = "macos")]
            Some(62) => "ELOOP",
            #[cfg(target_os = "macos")]
            Some(63) => "ENAMETOOLONG",
            #[cfg(target_os = "linux")]
            Some(11) => "EAGAIN",
            #[cfg(target_os = "linux")]
            Some(40) => "ELOOP",
            #[cfg(target_os = "linux")]
            Some(36) => "ENAMETOOLONG",
            _ => match cause.kind() {
                std::io::ErrorKind::NotFound => "ENOENT",
                std::io::ErrorKind::PermissionDenied => "EACCES",
                _ => "UNKNOWN",
            },
        }
    }

    fn refused(command: &str, cause: std::io::Error) -> RawWaitResult {
        RawWaitResult {
            code: -1,
            output: Vec::new(),
            error: format!("spawn {} {}", command, refusal_code(&cause)).into_bytes(),
            signal: 0,
        }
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

    // `argument_list` arrives as the Term list representation (a reference-counted mutable vec), borrowed to read
    pub fn run(
        command: String,
        argument_list: std::rc::Rc<std::cell::RefCell<Vec<String>>>,
        input: String,
        directory: String,
        environment: Environment,
    ) -> RawWaitResult {
        use std::io::Write;
        let mut shaped = std::process::Command::new(&command);
        shaped.args(argument_list.borrow().iter());
        if !directory.is_empty() {
            shaped.current_dir(&directory);
        }
        for (name, value) in environment.borrow().iter() {
            shaped.env(name.as_str(), value.as_str());
        }
        let spawned = shaped
            .stdin(std::process::Stdio::piped())
            .stdout(std::process::Stdio::piped())
            .stderr(std::process::Stdio::piped())
            .spawn();
        let mut child = match spawned {
            Ok(child) => child,
            Err(cause) => return refused(&command, cause),
        };
        let feeder = child.stdin.take().map(|mut stdin| {
            let bytes = input.into_bytes();
            std::thread::spawn(move || {
                let _ = stdin.write_all(&bytes);
            })
        });
        let out = child.wait_with_output();
        if let Some(feeder) = feeder {
            let _ = feeder.join();
        }
        match out {
            Ok(out) => {
                let (code, signal) = finished(out.status);
                RawWaitResult { code, output: out.stdout, error: out.stderr, signal }
            }
            Err(cause) => refused(&command, cause),
        }
    }
}
