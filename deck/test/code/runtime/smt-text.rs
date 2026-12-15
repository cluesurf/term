// Persistent incremental Z3 bridge on Rust (`@term/test/native/rust/smt-text`).
//
// Keeps one warm `z3 -in -memory:<MB>` child process across queries, framing each query
// inside `(push 1)` / `(pop 1)` + `(echo "__TERM_SMT_FRAME_END__")` with bounded timeout
// and memory, automatic restart on crash/timeout/error, and clean `"unavailable"` refusal
// when `z3` is not installed (or when `TERM_Z3_DISABLED=1`).
mod smt_text {
    use std::io::{BufRead, BufReader, Write};
    use std::process::{Child, ChildStdin, Command, Stdio};
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::{mpsc, Mutex, OnceLock};
    use std::thread;
    use std::time::Duration;

    const FRAME_SENTINEL: &str = "__TERM_SMT_FRAME_END__";
    const DEFAULT_TIMEOUT_MS: u64 = 5000;
    const DEFAULT_MEMORY_MB: u64 = 512;

    struct Z3Session {
        child: Child,
        stdin: ChildStdin,
        lines_rx: mpsc::Receiver<Option<String>>,
    }

    static SESSION: OnceLock<Mutex<Option<Z3Session>>> = OnceLock::new();
    static BINARY_MISSING: AtomicBool = AtomicBool::new(false);

    fn session_lock() -> &'static Mutex<Option<Z3Session>> {
        SESSION.get_or_init(|| Mutex::new(None))
    }

    fn configured_timeout_ms() -> u64 {
        std::env::var("TERM_Z3_TIMEOUT_MS")
            .ok()
            .and_then(|v| v.parse::<u64>().ok())
            .filter(|&v| v > 0)
            .unwrap_or(DEFAULT_TIMEOUT_MS)
    }

    fn configured_memory_mb() -> u64 {
        std::env::var("TERM_Z3_MEMORY_MB")
            .ok()
            .and_then(|v| v.parse::<u64>().ok())
            .filter(|&v| v >= 64)
            .unwrap_or(DEFAULT_MEMORY_MB)
    }

    fn is_disabled() -> bool {
        std::env::var("TERM_Z3_DISABLED").ok().as_deref() == Some("1")
    }

    fn spawn_session() -> Option<Z3Session> {
        if BINARY_MISSING.load(Ordering::Relaxed) {
            return None;
        }
        let binary = std::env::var("TERM_Z3").unwrap_or_else(|_| "z3".to_string());
        let memory_flag = format!("-memory:{}", configured_memory_mb());
        let mut child = match Command::new(&binary)
            .arg("-in")
            .arg(&memory_flag)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
        {
            Ok(child) => child,
            Err(error) => {
                if error.kind() == std::io::ErrorKind::NotFound {
                    BINARY_MISSING.store(true, Ordering::Relaxed);
                }
                return None;
            }
        };

        let stdin = match child.stdin.take() {
            Some(input) => input,
            None => {
                let _ = child.kill();
                return None;
            }
        };
        let stdout = match child.stdout.take() {
            Some(output) => output,
            None => {
                let _ = child.kill();
                return None;
            }
        };

        let (tx, rx) = mpsc::channel::<Option<String>>();
        thread::spawn(move || {
            let mut reader = BufReader::new(stdout);
            let mut line = String::new();
            loop {
                line.clear();
                match reader.read_line(&mut line) {
                    Ok(0) => {
                        let _ = tx.send(None);
                        break;
                    }
                    Ok(_) => {
                        let trimmed = line.trim_end_matches(&['\r', '\n'][..]).to_string();
                        if tx.send(Some(trimmed)).is_err() {
                            break;
                        }
                    }
                    Err(_) => {
                        let _ = tx.send(None);
                        break;
                    }
                }
            }
        });

        Some(Z3Session {
            child,
            stdin,
            lines_rx: rx,
        })
    }

    fn terminate_session(slot: &mut Option<Z3Session>) {
        if let Some(mut session) = slot.take() {
            let _ = session.child.kill();
            let _ = session.child.wait();
        }
    }

    fn frame_incremental_script(script: &str, timeout_ms: u64) -> String {
        let lines: Vec<&str> = script.lines().collect();
        let mut start_index = 0usize;
        while start_index < lines.len() && lines[start_index].trim().is_empty() {
            start_index += 1;
        }
        if start_index < lines.len() && lines[start_index].trim() == "(reset)" {
            start_index += 1;
        }
        let body_lines = &lines[start_index..];
        let has_inner_reset = body_lines.iter().any(|l| l.trim() == "(reset)");
        let body = body_lines.join("\n");
        if has_inner_reset {
            format!(
                "(set-option :timeout {})\n{}\n(reset)\n(echo \"{}\")\n",
                timeout_ms, body, FRAME_SENTINEL
            )
        } else {
            let mut hoisted_options: Vec<&str> = Vec::new();
            let mut first_non_option = 0usize;
            while first_non_option < body_lines.len() {
                let trimmed = body_lines[first_non_option].trim();
                if trimmed.is_empty() || trimmed.starts_with("(set-option ") {
                    if trimmed.starts_with("(set-option ") {
                        hoisted_options.push(trimmed);
                    }
                    first_non_option += 1;
                } else {
                    break;
                }
            }
            let inner_body = body_lines[first_non_option..].join("\n");
            let mut prefix = format!("(set-option :timeout {})\n", timeout_ms);
            for opt in hoisted_options {
                prefix.push_str(opt);
                prefix.push('\n');
            }
            format!(
                "{}(push 1)\n{}\n(pop 1)\n(echo \"{}\")\n",
                prefix, inner_body, FRAME_SENTINEL
            )
        }
    }

    fn run_on_session(session: &mut Z3Session, payload: &str, timeout_ms: u64) -> Result<String, ()> {
        if session.stdin.write_all(payload.as_bytes()).is_err() {
            return Err(());
        }
        if session.stdin.flush().is_err() {
            return Err(());
        }

        let deadline = std::time::Instant::now() + Duration::from_millis(timeout_ms + 500);
        let mut collected: Vec<String> = Vec::new();
        loop {
            let now = std::time::Instant::now();
            if now >= deadline {
                return Err(());
            }
            let remaining = deadline.saturating_duration_since(now);
            match session.lines_rx.recv_timeout(remaining) {
                Ok(Some(line)) => {
                    let trimmed = line.trim();
                    if trimmed == FRAME_SENTINEL
                        || trimmed == format!("\"{}\"", FRAME_SENTINEL)
                    {
                        return Ok(collected.join("\n"));
                    }
                    collected.push(line);
                }
                Ok(None) => return Err(()),
                Err(_) => return Err(()),
            }
        }
    }

    pub async fn evaluate(text: String) -> String {
        if is_disabled() {
            return "unavailable".to_string();
        }
        let timeout_ms = configured_timeout_ms();
        let payload = frame_incremental_script(&text, timeout_ms);
        let mut guard = match session_lock().lock() {
            Ok(g) => g,
            Err(poisoned) => poisoned.into_inner(),
        };

        for attempt in 0..2 {
            if guard.is_none() {
                *guard = spawn_session();
                if guard.is_none() {
                    return "unavailable".to_string();
                }
            }
            let outcome = match guard.as_mut() {
                Some(session) => run_on_session(session, &payload, timeout_ms),
                None => return "unavailable".to_string(),
            };
            match outcome {
                Ok(answer) => {
                    if !answer.trim_start().starts_with("(error") || attempt == 1 {
                        return answer;
                    }
                    terminate_session(&mut guard);
                }
                Err(()) => {
                    terminate_session(&mut guard);
                    if attempt == 1 {
                        return "unknown".to_string();
                    }
                }
            }
        }
        "unknown".to_string()
    }
}
