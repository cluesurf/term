// Terminal TTY detection, raw mode, ioctl window size, and raw I/O over Rust.
mod terminal {
    use std::io::{IsTerminal, Read, Write};
    use std::process::{Command, Stdio};

    pub fn is_terminal() -> bool {
        std::io::stdout().is_terminal()
    }

    pub fn is_error_terminal() -> bool {
        std::io::stderr().is_terminal()
    }

    pub fn has_environment() -> bool {
        true
    }

    pub fn set_raw(on: bool) -> bool {
        let args: &[&str] = if on { &["raw", "-echo"] } else { &["sane"] };
        Command::new("stty")
            .args(args)
            .stdin(Stdio::inherit())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status()
            .map(|status| status.success())
            .unwrap_or(false)
    }

    #[cfg(unix)]
    fn read_window_size() -> Option<(i64, i64)> {
        let mut size: libc::winsize = unsafe { std::mem::zeroed() };
        if unsafe { libc::ioctl(1, libc::TIOCGWINSZ, &mut size) } == 0 {
            Some((size.ws_col as i64, size.ws_row as i64))
        } else {
            None
        }
    }

    #[cfg(not(unix))]
    fn read_window_size() -> Option<(i64, i64)> {
        None
    }

    pub fn columns() -> i64 {
        match read_window_size() {
            Some((cols, _)) if cols > 0 => cols,
            _ => 80,
        }
    }

    pub fn rows() -> i64 {
        match read_window_size() {
            Some((_, count)) if count > 0 => count,
            _ => 24,
        }
    }

    pub fn read_input() -> String {
        let mut bytes = [0u8; 256];
        let count = std::io::stdin().read(&mut bytes).unwrap_or(0);
        String::from_utf8_lossy(&bytes[..count]).to_string()
    }

    pub fn write_output(value: impl AsRef<str>) -> bool {
        let mut stdout = std::io::stdout();
        stdout.write_all(value.as_ref().as_bytes()).is_ok() && stdout.flush().is_ok()
    }
}
