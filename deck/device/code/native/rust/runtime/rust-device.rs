// minimal-shim-ok: thin Rust OS desktop clipboard and URL launcher bridge with fail-closed unavailable fallback
mod rust_device {
    use std::io::Write;
    use std::process::{Command, Stdio};

    pub fn clipboard_read() -> String {
        #[cfg(target_os = "macos")]
        let output = Command::new("pbpaste").output();
        #[cfg(target_os = "linux")]
        let output = Command::new("wl-paste")
            .arg("--no-newline")
            .output()
            .or_else(|_| Command::new("xclip").args(["-o", "-selection", "clipboard"]).output());
        #[cfg(not(any(target_os = "macos", target_os = "linux")))]
        let output: Result<std::process::Output, std::io::Error> =
            Err(std::io::Error::new(std::io::ErrorKind::Unsupported, "unavailable"));

        match output {
            Ok(res) if res.status.success() => {
                let text = String::from_utf8_lossy(&res.stdout).to_string();
                if text.is_empty() { "none".to_string() } else { format!("value:{}", text) }
            }
            _ => "unavailable".to_string(),
        }
    }

    pub fn clipboard_write(value: String) -> String {
        #[cfg(target_os = "macos")]
        let spawn = Command::new("pbcopy").stdin(Stdio::piped()).spawn();
        #[cfg(target_os = "linux")]
        let spawn = Command::new("wl-copy")
            .stdin(Stdio::piped())
            .spawn()
            .or_else(|_| Command::new("xclip").args(["-i", "-selection", "clipboard"]).stdin(Stdio::piped()).spawn());
        #[cfg(not(any(target_os = "macos", target_os = "linux")))]
        let spawn: Result<std::process::Child, std::io::Error> =
            Err(std::io::Error::new(std::io::ErrorKind::Unsupported, "unavailable"));

        match spawn {
            Ok(mut child) => {
                if let Some(mut stdin) = child.stdin.take() {
                    if stdin.write_all(value.as_bytes()).is_err() {
                        return "failed:clipboard write failed".to_string();
                    }
                }
                match child.wait() {
                    Ok(status) if status.success() => "ok".to_string(),
                    _ => "unavailable".to_string(),
                }
            }
            Err(_) => "unavailable".to_string(),
        }
    }

    pub fn open_url(url: String) -> String {
        #[cfg(target_os = "macos")]
        let status = Command::new("open").arg(&url).status();
        #[cfg(target_os = "linux")]
        let status = Command::new("xdg-open").arg(&url).status();
        #[cfg(target_os = "windows")]
        let status = Command::new("cmd").args(["/C", "start", "", &url]).status();
        #[cfg(not(any(target_os = "macos", target_os = "linux", target_os = "windows")))]
        let status: Result<std::process::ExitStatus, std::io::Error> =
            Err(std::io::Error::new(std::io::ErrorKind::Unsupported, "unsupported"));

        match status {
            Ok(code) if code.success() => "ok".to_string(),
            _ => "unsupported".to_string(),
        }
    }
}
