// Whole-path sync file calls over std::fs plus Unix dirfd-backed openat/unlinkat confinement
// (O_NOFOLLOW | O_DIRECTORY | O_CLOEXEC) with raw binary base64 I/O and fail-closed non-Unix errors.
mod blocking {
    #[derive(Clone)]
    pub struct RawBytes { pub refusal: String, pub step: String, pub note: String, pub body: Vec<u8> }

    #[derive(Clone)]
    pub struct RawStat { pub kind: String, pub size: i64, pub changed: f64, pub inode: f64 }

    pub fn bytes_refusal(raw: RawBytes) -> String { raw.refusal }
    pub fn bytes_step(raw: RawBytes) -> String { raw.step }
    pub fn bytes_note(raw: RawBytes) -> String { raw.note }
    pub fn bytes_body(raw: RawBytes) -> Vec<u8> { raw.body }
    pub fn stat_kind(raw: RawStat) -> String { raw.kind }
    pub fn stat_size(raw: RawStat) -> i64 { raw.size }
    pub fn stat_changed(raw: RawStat) -> f64 { raw.changed }
    pub fn stat_inode(raw: RawStat) -> f64 { raw.inode }

    // runtime-include: refusal.rs

    fn moment(time: std::io::Result<std::time::SystemTime>) -> f64 {
        let at = match time { Ok(at) => at, Err(_) => return 0.0 };
        let (seconds, nanoseconds) = match at.duration_since(std::time::UNIX_EPOCH) {
            Ok(since) => (since.as_secs() as i64, since.subsec_nanos() as i64),
            Err(before) => {
                let back = before.duration();
                match back.subsec_nanos() {
                    0 => (-(back.as_secs() as i64), 0),
                    nanos => (-(back.as_secs() as i64) - 1, 1_000_000_000 - nanos as i64),
                }
            }
        };
        seconds as f64 * 1000.0 + nanoseconds as f64 / 1e6
    }

    #[cfg(unix)]
    fn inode(meta: &std::fs::Metadata) -> f64 {
        use std::os::unix::fs::MetadataExt;
        meta.ino() as f64
    }
    #[cfg(not(unix))]
    fn inode(_meta: &std::fs::Metadata) -> f64 { 0.0 }

    pub fn read_path(path: String) -> Vec<String> {
        use std::io::Read;
        let mut file = match std::fs::File::open(&path) { Ok(f) => f, Err(e) => return refused(&e, "open") };
        let mut bytes = Vec::new();
        match file.read_to_end(&mut bytes) {
            Ok(_) => { let mut out = carried(); out.push(String::from_utf8_lossy(&bytes).to_string()); out }
            Err(e) => refused(&e, "read"),
        }
    }

    fn bytes_raw(refusal: Vec<String>, body: Vec<u8>) -> RawBytes {
        let mut p = refusal.into_iter();
        RawBytes { refusal: p.next().unwrap_or_default(), step: p.next().unwrap_or_default(), note: p.next().unwrap_or_default(), body }
    }

    pub fn read_bytes_path(path: String) -> RawBytes {
        use std::io::Read;
        let mut file = match std::fs::File::open(&path) { Ok(f) => f, Err(e) => return bytes_raw(refused(&e, "open"), Vec::new()) };
        let mut bytes = Vec::new();
        match file.read_to_end(&mut bytes) {
            Ok(_) => bytes_raw(carried(), bytes),
            Err(e) => bytes_raw(refused(&e, "read"), Vec::new()),
        }
    }

    pub fn read_input() -> RawBytes {
        use std::io::Read;
        let mut bytes = Vec::new();
        match std::io::stdin().lock().read_to_end(&mut bytes) {
            Ok(_) => bytes_raw(carried(), bytes),
            Err(e) => bytes_raw(refused(&e, "read"), Vec::new()),
        }
    }

    pub fn exists_path(path: String) -> bool { std::path::Path::new(&path).exists() }

    pub fn stat_path(path: String) -> RawStat {
        match std::fs::metadata(&path) {
            Ok(m) => RawStat {
                kind: if m.is_dir() { "directory" } else if m.is_file() { "file" } else { "other" }.to_string(),
                size: m.len() as i64, changed: moment(m.modified()), inode: inode(&m),
            },
            Err(_) => RawStat { kind: "other".to_string(), size: 0, changed: 0.0, inode: 0.0 },
        }
    }

    pub fn list_path(path: String) -> Vec<String> {
        let entries = match std::fs::read_dir(&path) { Ok(e) => e, Err(e) => return refused(&e, "scandir") };
        let mut out = carried();
        for entry in entries {
            let entry = match entry { Ok(e) => e, Err(e) => return refused(&e, "scandir") };
            let kind = match entry.file_type() {
                Ok(k) if k.is_dir() => "directory",
                Ok(k) if k.is_symlink() => "link",
                Ok(k) if k.is_file() => "file",
                _ => "other",
            };
            out.push(entry.file_name().to_string_lossy().to_string());
            out.push(kind.to_string());
        }
        out
    }

    pub fn real_path(path: String) -> String {
        match std::fs::canonicalize(&path) {
            Ok(real) => {
                let text = real.to_string_lossy().to_string();
                #[cfg(windows)]
                {
                    if let Some(rest) = text.strip_prefix(r"\\?\UNC\") { return format!(r"\\{}", rest); }
                    if let Some(rest) = text.strip_prefix(r"\\?\") { return rest.replace('\\', "/"); }
                    return text.replace('\\', "/");
                }
                #[cfg(not(windows))]
                text
            }
            Err(_) => path,
        }
    }

    pub fn kind_path(path: String) -> String {
        match std::fs::symlink_metadata(&path) {
            Ok(meta) => {
                let k = meta.file_type();
                if k.is_symlink() { "link" } else if k.is_dir() { "directory" } else if k.is_file() { "file" } else { "other" }.to_string()
            }
            Err(_) => String::new(),
        }
    }

    pub fn rename_path(from: String, to: String) -> bool { std::fs::rename(&from, &to).is_ok() }
    pub fn remove_folder_path(path: String) -> bool { std::fs::remove_dir(&path).is_ok() }
    pub fn write_path(path: String, body: String) -> bool { std::fs::write(&path, body.as_bytes()).is_ok() }
    pub fn read_link_path(path: String) -> String { std::fs::read_link(&path).map(|t| t.to_string_lossy().to_string()).unwrap_or_default() }

    pub fn link_path(target: String, at: String) -> bool {
        #[cfg(unix)] { std::os::unix::fs::symlink(&target, &at).is_ok() }
        #[cfg(windows)] { std::os::windows::fs::symlink_dir(&target, &at).is_ok() }
    }

    fn parse_no_follow_frame(path: &str) -> (&str, &str, &str) {
        if let Some(rest) = path.strip_prefix('\0') {
            let mut it = rest.split('\0');
            return (it.next().unwrap_or(""), it.next().unwrap_or(""), it.next().unwrap_or(""));
        }
        if let Some(rel) = path.strip_prefix('/') { ("t", "/", rel) } else { ("t", ".", path) }
    }

    #[cfg(unix)]
    struct DirFd(libc::c_int);
    #[cfg(unix)]
    impl Drop for DirFd {
        fn drop(&mut self) { if self.0 >= 0 { unsafe { libc::close(self.0); } } }
    }

    #[cfg(unix)]
    fn open_dir_chain(root: &str, rel: &str) -> std::io::Result<(DirFd, std::ffi::CString)> {
        if root.is_empty() || rel.is_empty() {
            return Err(std::io::Error::from_raw_os_error(libc::EINVAL));
        }
        let segs: Vec<&str> = rel.split('/').filter(|s| !s.is_empty() && *s != ".").collect();
        if segs.is_empty() || segs.iter().any(|s| *s == ".." || s.contains('\\')) {
            return Err(std::io::Error::from_raw_os_error(libc::EINVAL));
        }
        let root_c = std::ffi::CString::new(root).map_err(|_| std::io::Error::from_raw_os_error(libc::EINVAL))?;
        let root_fd = unsafe { libc::open(root_c.as_ptr(), libc::O_RDONLY | libc::O_DIRECTORY | libc::O_CLOEXEC) };
        if root_fd < 0 { return Err(std::io::Error::last_os_error()); }
        let mut dir = DirFd(root_fd);
        for seg in &segs[..segs.len() - 1] {
            let seg_c = std::ffi::CString::new(*seg).map_err(|_| std::io::Error::from_raw_os_error(libc::EINVAL))?;
            let next_fd = unsafe { libc::openat(dir.0, seg_c.as_ptr(), libc::O_RDONLY | libc::O_NOFOLLOW | libc::O_DIRECTORY | libc::O_CLOEXEC) };
            if next_fd < 0 { return Err(std::io::Error::last_os_error()); }
            dir = DirFd(next_fd);
        }
        let leaf_c = std::ffi::CString::new(segs[segs.len() - 1]).map_err(|_| std::io::Error::from_raw_os_error(libc::EINVAL))?;
        Ok((dir, leaf_c))
    }

    pub fn read_no_follow_path(path: String) -> Vec<String> {
        if path == "\0p\0" { let mut out = carried(); out.push("dirfd".to_string()); return out; }
        #[cfg(not(unix))]
        { return vec!["ENOTSUP".to_string(), "open".to_string(), "O_NOFOLLOW dirfd operations require Unix".to_string()]; }
        #[cfg(unix)]
        {
            use std::io::Read;
            use std::os::unix::io::FromRawFd;
            let (op, root, rel) = parse_no_follow_frame(&path);
            let (dir, leaf) = match open_dir_chain(root, rel) { Ok(pair) => pair, Err(e) => return refused(&e, "open") };
            let fd = unsafe { libc::openat(dir.0, leaf.as_ptr(), libc::O_RDONLY | libc::O_NOFOLLOW | libc::O_CLOEXEC) };
            if fd < 0 { return refused(&std::io::Error::last_os_error(), "open"); }
            let mut file = unsafe { std::fs::File::from_raw_fd(fd) };
            let mut bytes = Vec::new();
            match file.read_to_end(&mut bytes) {
                Ok(_) => {
                    let mut out = carried();
                    if op == "b" {
                        out.push(::base64::Engine::encode(&::base64::engine::general_purpose::STANDARD, &bytes));
                    } else {
                        out.push(String::from_utf8_lossy(&bytes).to_string());
                    }
                    out
                }
                Err(e) => refused(&e, "read"),
            }
        }
    }

    pub fn write_no_follow_path(path: String, body: String) -> Vec<String> {
        #[cfg(not(unix))]
        { let _ = (path, body); return vec!["ENOTSUP".to_string(), "open".to_string(), "O_NOFOLLOW dirfd operations require Unix".to_string()]; }
        #[cfg(unix)]
        {
            use std::io::Write;
            use std::os::unix::io::FromRawFd;
            let (op, root, rel) = parse_no_follow_frame(&path);
            let (dir, leaf) = match open_dir_chain(root, rel) { Ok(pair) => pair, Err(e) => return refused(&e, "open") };
            if op == "u" {
                let rc = unsafe { libc::unlinkat(dir.0, leaf.as_ptr(), 0) };
                return if rc == 0 { carried() } else { refused(&std::io::Error::last_os_error(), "unlink") };
            }
            if op == "d" {
                let rc = unsafe { libc::unlinkat(dir.0, leaf.as_ptr(), libc::AT_REMOVEDIR) };
                return if rc == 0 { carried() } else { refused(&std::io::Error::last_os_error(), "rmdir") };
            }
            let payload = if op == "b" {
                match ::base64::Engine::decode(&::base64::engine::general_purpose::STANDARD, body.as_bytes()) {
                    Ok(bytes) => bytes,
                    Err(_) => return vec!["EINVAL".to_string(), "write".to_string(), "invalid base64 payload".to_string()],
                }
            } else { body.into_bytes() };
            let flags = libc::O_WRONLY | libc::O_CREAT | libc::O_TRUNC | libc::O_NOFOLLOW | libc::O_CLOEXEC;
            let fd = unsafe { libc::openat(dir.0, leaf.as_ptr(), flags, 0o644u32 as libc::c_uint) };
            if fd < 0 { return refused(&std::io::Error::last_os_error(), "open"); }
            let mut file = unsafe { std::fs::File::from_raw_fd(fd) };
            match file.write_all(&payload) { Ok(()) => carried(), Err(e) => refused(&e, "write") }
        }
    }
}
