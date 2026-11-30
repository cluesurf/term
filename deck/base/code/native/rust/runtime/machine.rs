// Machine facts for rust. The platform and architecture are named as node's `os.platform()` and `os.arch()` name them
// (`macos` is `darwin`, `aarch64` is `arm64`, `x86_64` is `x64`), so a program branches on one set of names. Reached
// only through the public machine API.
mod machine {
    pub fn cores() -> i64 {
        std::thread::available_parallelism().map(|n| n.get() as i64).unwrap_or(1)
    }

    pub fn platform() -> String {
        match std::env::consts::OS {
            "macos" => "darwin",
            "windows" => "win32",
            other => other,
        }
        .to_string()
    }

    pub fn architecture() -> String {
        match std::env::consts::ARCH {
            "aarch64" => "arm64",
            "x86_64" => "x64",
            "x86" => "ia32",
            other => other,
        }
        .to_string()
    }

    // the runtime running the program: a compiled binary carries no runtime version of its own to name
    pub fn runtime() -> String {
        "rust".to_string()
    }

    // the host name as node's `os.hostname()` answers it: gethostname(2) through extern "C", as current.rs reaches
    // signal(2), so it builds with a bare rustc and no crate. Windows names it in COMPUTERNAME, as libuv reads it there
    pub fn hostname() -> String {
        #[cfg(unix)]
        {
            extern "C" {
                fn gethostname(name: *mut u8, len: usize) -> i32;
            }
            // 256 holds any host name: POSIX caps it at HOST_NAME_MAX, 255 on macOS and 64 on Linux
            let mut buffer = [0u8; 256];
            if unsafe { gethostname(buffer.as_mut_ptr(), buffer.len()) } != 0 {
                return String::new();
            }
            let end = buffer.iter().position(|&byte| byte == 0).unwrap_or(buffer.len());
            String::from_utf8_lossy(&buffer[..end]).into_owned()
        }
        #[cfg(not(unix))]
        {
            std::env::var("COMPUTERNAME").unwrap_or_default()
        }
    }
}
