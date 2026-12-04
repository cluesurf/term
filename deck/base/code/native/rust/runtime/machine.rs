// Machine facts for rust. The platform and architecture are named as node's `os.platform()` and `os.arch()` name them
// (`macos` is `darwin`, `aarch64` is `arm64`, `x86_64` is `x64`), so a program branches on one set of names. Reached
// only through the public machine API. The processor, memory and kernel facts are read where libuv reads them for node
// (sysctl on macOS, /proc on Linux), so every backend answers node's values.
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

    // the one-minute load average as node's `os.loadavg()[0]` answers it: getloadavg(3), which libuv reads too. 0 where
    // the system keeps none (Windows) or will not answer
    pub fn load_average() -> f64 {
        #[cfg(unix)]
        {
            extern "C" {
                fn getloadavg(loads: *mut f64, count: i32) -> i32;
            }
            let mut loads = [0f64; 3];
            if unsafe { getloadavg(loads.as_mut_ptr(), 3) } < 1 {
                return 0.0;
            }
            loads[0]
        }
        #[cfg(not(unix))]
        {
            0.0
        }
    }

    // the first processor's model as node's `os.cpus()[0].model` answers it: libuv reads sysctl
    // machdep.cpu.brand_string on macOS and the first `model name` line of /proc/cpuinfo on Linux. `unknown` when the
    // system names none
    pub fn processor_model() -> String {
        #[cfg(target_os = "macos")]
        let model = sysctl_text("machdep.cpu.brand_string");
        #[cfg(target_os = "linux")]
        let model = proc_field("/proc/cpuinfo", "model name");
        #[cfg(not(any(target_os = "macos", target_os = "linux")))]
        let model: Option<String> = None;
        match model {
            Some(text) if !text.is_empty() => text,
            _ => "unknown".to_string(),
        }
    }

    // the physical memory in bytes as node's `os.totalmem()` answers it: libuv reads sysctl hw.memsize on macOS and
    // /proc/meminfo's MemTotal (kibibytes) on Linux. 0 when the system will not answer
    pub fn total_memory() -> i64 {
        #[cfg(target_os = "macos")]
        {
            match sysctl_bytes("hw.memsize") {
                Some(bytes) if bytes.len() == 8 => {
                    let mut word = [0u8; 8];
                    word.copy_from_slice(&bytes);
                    u64::from_ne_bytes(word) as i64
                }
                _ => 0,
            }
        }
        #[cfg(target_os = "linux")]
        {
            proc_field("/proc/meminfo", "MemTotal")
                .and_then(|text| text.split_whitespace().next().and_then(|n| n.parse::<i64>().ok()))
                .map(|kibibytes| kibibytes * 1024)
                .unwrap_or(0)
        }
        #[cfg(not(any(target_os = "macos", target_os = "linux")))]
        {
            0
        }
    }

    // the kernel's name as node's `os.type()` answers it, uname(2)'s sysname: what macOS's uname reads from sysctl
    // kern.ostype and Linux's from /proc/sys/kernel/ostype. `Windows_NT` on Windows, as libuv names it
    pub fn kernel_name() -> String {
        #[cfg(target_os = "macos")]
        {
            sysctl_text("kern.ostype").unwrap_or_default()
        }
        #[cfg(target_os = "linux")]
        {
            proc_text("/proc/sys/kernel/ostype")
        }
        #[cfg(windows)]
        {
            "Windows_NT".to_string()
        }
        #[cfg(not(any(target_os = "macos", target_os = "linux", windows)))]
        {
            String::new()
        }
    }

    // the kernel's release as node's `os.release()` answers it, uname(2)'s release: sysctl kern.osrelease on macOS,
    // /proc/sys/kernel/osrelease on Linux
    pub fn kernel_release() -> String {
        #[cfg(target_os = "macos")]
        {
            sysctl_text("kern.osrelease").unwrap_or_default()
        }
        #[cfg(target_os = "linux")]
        {
            proc_text("/proc/sys/kernel/osrelease")
        }
        #[cfg(not(any(target_os = "macos", target_os = "linux")))]
        {
            String::new()
        }
    }

    // sysctlbyname(3) through extern "C", as hostname reaches gethostname(2): the length first, then the value
    #[cfg(target_os = "macos")]
    fn sysctl_bytes(name: &str) -> Option<Vec<u8>> {
        extern "C" {
            fn sysctlbyname(
                name: *const std::os::raw::c_char,
                old: *mut u8,
                old_length: *mut usize,
                new: *mut u8,
                new_length: usize,
            ) -> i32;
        }
        let key = std::ffi::CString::new(name).ok()?;
        let mut length: usize = 0;
        let asked = unsafe { sysctlbyname(key.as_ptr(), std::ptr::null_mut(), &mut length, std::ptr::null_mut(), 0) };
        if asked != 0 {
            return None;
        }
        let mut buffer = vec![0u8; length];
        let read = unsafe { sysctlbyname(key.as_ptr(), buffer.as_mut_ptr(), &mut length, std::ptr::null_mut(), 0) };
        if read != 0 {
            return None;
        }
        buffer.truncate(length);
        Some(buffer)
    }

    // a sysctl text, its closing NUL dropped
    #[cfg(target_os = "macos")]
    fn sysctl_text(name: &str) -> Option<String> {
        let bytes = sysctl_bytes(name)?;
        let end = bytes.iter().position(|&byte| byte == 0).unwrap_or(bytes.len());
        Some(String::from_utf8_lossy(&bytes[..end]).trim().to_string())
    }

    // a whole /proc file, trimmed, or empty when it cannot be read
    #[cfg(target_os = "linux")]
    fn proc_text(path: &str) -> String {
        std::fs::read_to_string(path).map(|text| text.trim().to_string()).unwrap_or_default()
    }

    // the value of the first `<key> : <value>` line of a /proc file whose key is `key`
    #[cfg(target_os = "linux")]
    fn proc_field(path: &str, key: &str) -> Option<String> {
        let text = std::fs::read_to_string(path).ok()?;
        text.lines().find_map(|line| {
            let (name, value) = line.split_once(':')?;
            if name.trim() == key {
                Some(value.trim().to_string())
            } else {
                None
            }
        })
    }
}
