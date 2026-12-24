// Asynchronous filesystem runtime for the rust target: the standard library's blocking `std::fs` calls, each HANDED
// BACK (note/project/term/decision/001-native-work-hands-back-to-the-loop.md). `crate::__term_hand_back` runs the call
// on the runtime's pool of 4 worker threads and the waiting task resumes on the program's one thread when the answer
// comes back, so a read that blocks (a FIFO, a slow disk) stalls no other job. No tokio: a program that reads a file
// builds with plain `rustc`, and tokio::fs was a blocking pool too, one that never ran under Term's executor.
//
// TOTAL, LIKE THE REST OF THE NATIVE SURFACE, BUT FOR `file_write` AND `file_read`. std::fs returns `io::Result`, and a
// failure reads as the empty / false / zero answer here rather than unwinding through emitted code that has no way to
// catch it. `file_write` and `file_read` answer their refusal instead, as a list of text (refusal.rs: the code name,
// empty when carried out, the step and the host text, then the read's text), and the binding raises it as `failure`
// worded in Term, or `absence` for ENOENT (term/compiler decision 021 point 4a, item 1499). A handle op is the other place a failure cannot be papered over, and `handle_open` says so by panicking on a
// path it cannot open.
//
// Reached only through the public file API. See note/project/term/stdlib/native-async-file-and-server.md.
mod aio {
    use std::io::{Read, Seek, Write};
    use std::sync::{Arc, Mutex};

    // an open file, shared so the emitted `file` struct stays Clone (every emitted struct derives it) and close
    // takes the OS File once so every alias immediately observes the handle as closed (`None`).
    pub struct HandleState {
        pub file: Option<std::fs::File>,
        pub append: bool,
        pub tail: Vec<u8>,
        pub refusal: Vec<String>,
    }

    pub type Handle = Arc<Mutex<HandleState>>;

    // runtime-include: refusal.rs

    // ---- whole file ----

    // the refusal first (refusal.rs), then the text, decoded as node's readFile decodes: a byte that is not UTF-8 is
    // U+FFFD. open(2) is the `open` step and the reads the `read` step, as node names them: a folder opens and its read
    // is refused
    pub async fn file_read(path: String) -> Vec<String> {
        crate::__term_hand_back(move || {
            let mut file = match std::fs::File::open(&path) {
                Ok(file) => file,
                Err(failure) => return refused(&failure, "open"),
            };

            let mut bytes = Vec::new();

            match file.read_to_end(&mut bytes) {
                Ok(_) => {
                    let mut out = carried();
                    out.push(String::from_utf8_lossy(&bytes).to_string());
                    out
                }
                Err(failure) => refused(&failure, "read"),
            }
        })
        .await
    }

    pub async fn file_read_bytes(path: String) -> Vec<u8> {
        crate::__term_hand_back(move || std::fs::read(&path).unwrap_or_default()).await
    }

    // the file made or cut, then the whole text written, as node's writeFile: open(2) is the `open` step, the writes
    // the `write` step
    pub async fn file_write(path: String, data: String) -> Vec<String> {
        crate::__term_hand_back(move || {
            let mut file = match std::fs::OpenOptions::new()
                .write(true)
                .create(true)
                .truncate(true)
                .open(&path)
            {
                Ok(file) => file,
                Err(failure) => return refused(&failure, "open"),
            };

            match file.write_all(data.as_bytes()) {
                Ok(_) => carried(),
                Err(failure) => refused(&failure, "write"),
            }
        })
        .await
    }

    pub async fn file_write_bytes(path: String, data: Vec<u8>) {
        crate::__term_hand_back(move || {
            let _ = std::fs::write(&path, data);
        })
        .await
    }

    pub async fn file_append(path: String, data: String) {
        crate::__term_hand_back(move || {
            if let Ok(mut file) = std::fs::OpenOptions::new().create(true).append(true).open(&path) {
                let _ = file.write_all(data.as_bytes());
            }
        })
        .await
    }

    #[cfg(unix)]
    type DirId = (u64, u64);

    #[cfg(not(unix))]
    type DirId = std::path::PathBuf;

    #[cfg(unix)]
    fn dir_id(path: &std::path::Path) -> Option<DirId> {
        use std::os::unix::fs::MetadataExt;
        std::fs::metadata(path).ok().map(|meta| (meta.dev(), meta.ino()))
    }

    #[cfg(not(unix))]
    fn dir_id(path: &std::path::Path) -> Option<DirId> {
        std::fs::canonicalize(path).ok()
    }

    // `deep` copies a directory tree; without it this is a single file copy, the same split node's `cp` /
    // `copyFile` pair makes
    pub async fn file_copy(from: String, to: String, deep: bool) {
        crate::__term_hand_back(move || {
            if deep {
                let mut visited = std::collections::HashSet::new();
                copy_tree(from.into(), to.into(), &mut visited);
            } else {
                let _ = std::fs::copy(&from, &to);
            }
        })
        .await
    }

    fn copy_tree(
        from: std::path::PathBuf,
        to: std::path::PathBuf,
        visited: &mut std::collections::HashSet<DirId>,
    ) {
        let meta = match std::fs::metadata(&from) {
            Ok(meta) => meta,
            Err(_) => return,
        };

        if !meta.is_dir() {
            let _ = std::fs::copy(&from, &to);

            return;
        }

        if let Some(id) = dir_id(&from) {
            if !visited.insert(id) {
                return;
            }
        }

        let _ = std::fs::create_dir_all(&to);
        // guard against copying a directory into a subdirectory of itself
        if let Some(dest_id) = dir_id(&to) {
            visited.insert(dest_id);
        }

        let entries = match std::fs::read_dir(&from) {
            Ok(entries) => entries,
            Err(_) => return,
        };

        for entry in entries.flatten() {
            copy_tree(entry.path(), to.join(entry.file_name()), visited);
        }
    }

    pub async fn file_move(from: String, to: String) {
        crate::__term_hand_back(move || {
            let _ = std::fs::rename(&from, &to);
        })
        .await
    }

    // `deep` removes a directory tree. Without it a directory is still removed when empty, so `remove` means the
    // same thing on a file and on a directory, the way node's `rm` does.
    pub async fn file_remove(path: String, deep: bool) {
        crate::__term_hand_back(move || {
            if deep {
                if std::fs::remove_dir_all(&path).is_ok() {
                    return;
                }

                let _ = std::fs::remove_file(&path);

                return;
            }

            if std::fs::remove_file(&path).is_ok() {
                return;
            }

            let _ = std::fs::remove_dir(&path);
        })
        .await
    }

    // an empty `kind` asks only whether the path exists; "file" / "directory" / "link" ask what it is. A link is
    // asked of the link itself (`symlink_metadata`), everything else follows it, which is what node's `stat` /
    // `lstat` split does.
    pub async fn file_test(path: String, kind: String) -> bool {
        crate::__term_hand_back(move || {
            if kind == "link" {
                return std::fs::symlink_metadata(&path)
                    .map(|meta| meta.file_type().is_symlink())
                    .unwrap_or(false);
            }

            let meta = match std::fs::metadata(&path) {
                Ok(meta) => meta,
                Err(_) => return false,
            };

            match kind.as_str() {
                "" => true,
                "file" => meta.is_file(),
                "directory" => meta.is_dir(),
                _ => true,
            }
        })
        .await
    }

    // ---- link ----

    pub async fn link_make(from: String, to: String, hard: bool) {
        crate::__term_hand_back(move || {
            if hard {
                let _ = std::fs::hard_link(&from, &to);
            } else {
                symlink(&from, &to);
            }
        })
        .await
    }

    #[cfg(unix)]
    fn symlink(from: &str, to: &str) {
        let _ = std::os::unix::fs::symlink(from, to);
    }

    // Windows makes a file link and a directory link with two calls. Node's `symlink` with no type picks one by
    // what the target is, read from the link's own folder, and so does this.
    #[cfg(windows)]
    fn symlink(from: &str, to: &str) {
        let base = std::path::Path::new(to).parent().unwrap_or(std::path::Path::new(""));

        if base.join(from).is_dir() {
            let _ = std::os::windows::fs::symlink_dir(from, to);
        } else {
            let _ = std::os::windows::fs::symlink_file(from, to);
        }
    }

    pub async fn link_read(path: String) -> String {
        crate::__term_hand_back(move || {
            std::fs::read_link(&path)
                .map(|target| target.to_string_lossy().to_string())
                .unwrap_or_default()
        })
        .await
    }

    // ---- permission and owner ----

    // The mode is the full `st_mode`, kind bits and all, the number node's `stat().mode` reads on each system.
    pub async fn permission_read(path: String) -> i64 {
        crate::__term_hand_back(move || std::fs::metadata(&path).map(|meta| mode_of(&meta)).unwrap_or(0)).await
    }

    #[cfg(unix)]
    fn mode_of(meta: &std::fs::Metadata) -> i64 {
        use std::os::unix::fs::PermissionsExt;

        meta.permissions().mode() as i64
    }

    // Windows has no mode, only a read-only flag. This is the mode libuv (so node) makes of it: the kind
    // (link 0o120000, directory 0o040000, else file 0o100000), then 0o444 when read-only and 0o666 when not.
    #[cfg(windows)]
    fn mode_of(meta: &std::fs::Metadata) -> i64 {
        let kind = if meta.file_type().is_symlink() {
            0o120000
        } else if meta.is_dir() {
            0o040000
        } else {
            0o100000
        };

        kind | if meta.permissions().readonly() { 0o444 } else { 0o666 }
    }

    pub async fn permission_write(path: String, mode: i64) {
        crate::__term_hand_back(move || mode_write(&path, mode)).await
    }

    #[cfg(unix)]
    fn mode_write(path: &str, mode: i64) {
        use std::os::unix::fs::PermissionsExt;

        let _ = std::fs::set_permissions(path, std::fs::Permissions::from_mode(mode as u32));
    }

    // the owner's write bit (0o200) is the read-only flag, the one part of a mode Windows keeps, as libuv's chmod
    #[cfg(windows)]
    fn mode_write(path: &str, mode: i64) {
        if let Ok(meta) = std::fs::metadata(path) {
            let mut permissions = meta.permissions();
            permissions.set_readonly(mode & 0o200 == 0);
            let _ = std::fs::set_permissions(path, permissions);
        }
    }

    pub async fn owner_user(path: String) -> i64 {
        crate::__term_hand_back(move || std::fs::metadata(&path).map(|meta| owner_of(&meta).0).unwrap_or(0)).await
    }

    pub async fn owner_group(path: String) -> i64 {
        crate::__term_hand_back(move || std::fs::metadata(&path).map(|meta| owner_of(&meta).1).unwrap_or(0)).await
    }

    #[cfg(unix)]
    fn owner_of(meta: &std::fs::Metadata) -> (i64, i64) {
        use std::os::unix::fs::MetadataExt;

        (meta.uid() as i64, meta.gid() as i64)
    }

    // Windows owners are security identifiers, not numbers: node's `stat` reads uid and gid 0 there, and so does this
    #[cfg(windows)]
    fn owner_of(_meta: &std::fs::Metadata) -> (i64, i64) {
        (0, 0)
    }

    // std has no chown: this is the libc call, which is what every crate that offers one does. A failure is
    // swallowed, like every other write here.
    pub async fn owner_write(path: String, user: i64, group: i64) {
        crate::__term_hand_back(move || owner_change(path, user, group)).await
    }

    #[cfg(unix)]
    fn owner_change(path: String, user: i64, group: i64) {
        if let Ok(path) = std::ffi::CString::new(path) {
            unsafe {
                libc::chown(path.as_ptr(), user as libc::uid_t, group as libc::gid_t);
            }
        }
    }

    // node's `chown` on Windows (libuv) changes nothing and succeeds: there is no numeric owner to set
    #[cfg(windows)]
    fn owner_change(_path: String, _user: i64, _group: i64) {}

    // ---- temporary ----

    fn is_safe_temp_affix(text: &str) -> bool {
        !text.contains('/') && !text.contains('\\') && !text.contains('\0') && !text.contains("..")
    }

    // A unique private name under the system temp directory. `kind` is "file" or "directory".
    // Rejects path separators, NUL bytes, and `..` in `prefix`/`suffix` and creates exclusively
    // with `0o600` (file) or `0o700` (directory) on Unix.
    pub async fn temporary_make(kind: String, prefix: String, suffix: String) -> String {
        if !is_safe_temp_affix(&prefix) || !is_safe_temp_affix(&suffix) {
            return String::new();
        }
        let name = format!("{}{}{}", prefix, uuid::Uuid::new_v4(), suffix);
        let path = std::env::temp_dir().join(name);

        crate::__term_hand_back(move || {
            let created = if kind == "directory" {
                let mut builder = std::fs::DirBuilder::new();
                #[cfg(unix)]
                {
                    use std::os::unix::fs::DirBuilderExt;
                    builder.mode(0o700);
                }
                builder.create(&path).is_ok()
            } else {
                let mut options = std::fs::OpenOptions::new();
                options.write(true).create_new(true);
                #[cfg(unix)]
                {
                    use std::os::unix::fs::OpenOptionsExt;
                    options.mode(0o600);
                }
                options.open(&path).is_ok()
            };

            if created {
                path.to_string_lossy().to_string()
            } else {
                String::new()
            }
        })
        .await
    }

    // ---- handle ----

    fn closed_refusal(step: &str) -> Vec<String> {
        vec![
            "EBADF".to_string(),
            step.to_string(),
            "file handle is closed".to_string(),
        ]
    }

    fn invalid_open_refusal(message: &str) -> Vec<String> {
        vec![
            "EINVAL".to_string(),
            "open".to_string(),
            message.to_string(),
        ]
    }

    pub async fn handle_open(
        path: String,
        read: bool,
        write: bool,
        create: bool,
        append: bool,
        clear: bool,
    ) -> Handle {
        if !read && !write {
            return Arc::new(Mutex::new(HandleState {
                file: None,
                append: false,
                tail: Vec::new(),
                refusal: invalid_open_refusal("read or write must be true"),
            }));
        }
        if !write && (create || clear || append) {
            return Arc::new(Mutex::new(HandleState {
                file: None,
                append: false,
                tail: Vec::new(),
                refusal: invalid_open_refusal("write must be true when create, clear, or append is true"),
            }));
        }
        if append && clear {
            return Arc::new(Mutex::new(HandleState {
                file: None,
                append: false,
                tail: Vec::new(),
                refusal: invalid_open_refusal("append and clear cannot both be true"),
            }));
        }

        let mut options = std::fs::OpenOptions::new();
        options.read(read);

        if append {
            options.append(true);
        } else if write {
            options.write(true);
        }

        options.create(create).truncate(clear);

        let opened = crate::__term_hand_back(move || options.open(&path)).await;

        match opened {
            Ok(file) => Arc::new(Mutex::new(HandleState {
                file: Some(file),
                append,
                tail: Vec::new(),
                refusal: carried(),
            })),
            Err(failure) => Arc::new(Mutex::new(HandleState {
                file: None,
                append,
                tail: Vec::new(),
                refusal: refused(&failure, "open"),
            })),
        }
    }

    pub fn handle_refusal(file: Handle) -> Vec<String> {
        match file.lock() {
            Ok(state) => state.refusal.clone(),
            Err(_) => vec![
                "EIO".to_string(),
                "handle".to_string(),
                "file handle lock poisoned".to_string(),
            ],
        }
    }

    // Idempotent close: takes `Option<File>` once so the OS descriptor closes immediately and every alias observes
    // `None` (EBADF) on subsequent operations.
    pub async fn handle_close(file: Handle) {
        crate::__term_hand_back(move || {
            let mut state = match file.lock() {
                Ok(state) => state,
                Err(_) => return,
            };
            state.refusal = carried();
            state.tail.clear();

            if let Some(mut held) = state.file.take() {
                if let Err(failure) = held.flush() {
                    state.refusal = refused(&failure, "close");
                }
                drop(held);
            }
        })
        .await
    }

    pub async fn handle_read(file: Handle, size: i64) -> String {
        crate::__term_hand_back(move || {
            let mut state = match file.lock() {
                Ok(state) => state,
                Err(_) => return String::new(),
            };
            state.refusal = carried();

            if state.file.is_none() {
                state.refusal = closed_refusal("read");
                return String::new();
            }

            if size <= 0 {
                return String::new();
            }

            let want = size as usize;

            loop {
                let mut buffer = vec![0u8; want];
                let count = match state.file.as_mut() {
                    Some(held) => match held.read(&mut buffer) {
                        Ok(count) => count,
                        Err(failure) => {
                            state.refusal = refused(&failure, "read");
                            return String::new();
                        }
                    },
                    None => {
                        state.refusal = closed_refusal("read");
                        return String::new();
                    }
                };

                if count == 0 {
                    let rest = std::mem::take(&mut state.tail);
                    return String::from_utf8_lossy(&rest).to_string();
                }

                let mut bytes = std::mem::take(&mut state.tail);
                bytes.extend_from_slice(&buffer[..count]);
                let keep = bytes.len() - incomplete_tail(&bytes);
                state.tail = bytes.split_off(keep);

                if !bytes.is_empty() {
                    return String::from_utf8_lossy(&bytes).to_string();
                }
            }
        })
        .await
    }

    pub async fn handle_read_bytes(file: Handle, size: i64) -> Vec<u8> {
        crate::__term_hand_back(move || {
            let mut state = match file.lock() {
                Ok(state) => state,
                Err(_) => return Vec::new(),
            };
            state.refusal = carried();

            let held = match state.file.as_mut() {
                Some(held) => held,
                None => {
                    state.refusal = closed_refusal("read");
                    return Vec::new();
                }
            };

            if size <= 0 {
                return Vec::new();
            }

            let mut buffer = vec![0u8; size as usize];
            match held.read(&mut buffer) {
                Ok(count) => {
                    buffer.truncate(count);
                    buffer
                }
                Err(failure) => {
                    state.refusal = refused(&failure, "read");
                    Vec::new()
                }
            }
        })
        .await
    }

    pub async fn handle_write(file: Handle, data: String) -> i64 {
        crate::__term_hand_back(move || {
            let mut state = match file.lock() {
                Ok(state) => state,
                Err(_) => return 0,
            };
            state.refusal = carried();

            let held = match state.file.as_mut() {
                Some(held) => held,
                None => {
                    state.refusal = closed_refusal("write");
                    return 0;
                }
            };

            let bytes = data.as_bytes();
            match held.write_all(bytes) {
                Ok(()) => bytes.len() as i64,
                Err(failure) => {
                    state.refusal = refused(&failure, "write");
                    0
                }
            }
        })
        .await
    }

    // `frame` is "start" (absolute), "relative" (from where the cursor is) or "end" (back from the end), the same
    // three SEEK_SET / SEEK_CUR / SEEK_END mean
    pub async fn handle_seek(file: Handle, offset: i64, frame: String) {
        let seek = match frame.as_str() {
            "relative" => std::io::SeekFrom::Current(offset),
            "end" => std::io::SeekFrom::End(-offset),
            _ => std::io::SeekFrom::Start(offset.max(0) as u64),
        };

        crate::__term_hand_back(move || {
            let mut state = match file.lock() {
                Ok(state) => state,
                Err(_) => return,
            };
            state.refusal = carried();

            let held = match state.file.as_mut() {
                Some(held) => held,
                None => {
                    state.refusal = closed_refusal("seek");
                    return;
                }
            };

            match held.seek(seek) {
                Ok(_) => state.tail.clear(),
                Err(failure) => state.refusal = refused(&failure, "seek"),
            }
        })
        .await
    }

    pub async fn handle_flush(file: Handle) {
        crate::__term_hand_back(move || {
            let mut state = match file.lock() {
                Ok(state) => state,
                Err(_) => return,
            };
            state.refusal = carried();

            let held = match state.file.as_ref() {
                Some(held) => held,
                None => {
                    state.refusal = closed_refusal("flush");
                    return;
                }
            };

            if let Err(failure) = held.sync_data() {
                state.refusal = refused(&failure, "flush");
            }
        })
        .await
    }

    pub async fn handle_clear(file: Handle, size: i64) {
        crate::__term_hand_back(move || {
            let mut state = match file.lock() {
                Ok(state) => state,
                Err(_) => return,
            };
            state.refusal = carried();

            let held = match state.file.as_ref() {
                Some(held) => held,
                None => {
                    state.refusal = closed_refusal("clear");
                    return;
                }
            };

            match held.set_len(size.max(0) as u64) {
                Ok(()) => state.tail.clear(),
                Err(failure) => state.refusal = refused(&failure, "clear"),
            }
        })
        .await
    }

    // ---- streams ----

    // A read stream is the open file plus how many bytes of the window are left. `size` 0 means to the end. `tail` holds
    // the bytes of a character a chunk boundary split, until the next chunk completes it (decision 067 section 3,
    // term-self-host-001-0380).
    pub type Reader = Arc<Mutex<ReaderState>>;

    pub struct ReaderState {
        pub file: Option<std::fs::File>,
        pub left: Option<u64>,
        pub tail: Vec<u8>,
    }

    // how many trailing bytes begin a valid UTF-8 character the bytes do not complete: 0 to 3
    fn incomplete_tail(bytes: &[u8]) -> usize {
        for back in 1..=bytes.len().min(3) {
            let byte = bytes[bytes.len() - back];

            if byte & 0xC0 == 0x80 {
                continue;
            }

            let need = if (0xF0..=0xF4).contains(&byte) {
                4
            } else if (0xE0..=0xEF).contains(&byte) {
                3
            } else if (0xC2..=0xDF).contains(&byte) {
                2
            } else {
                1
            };

            return if need > back { back } else { 0 };
        }

        0
    }

    pub async fn reader_open(path: String, start: i64, size: i64) -> Reader {
        let file = crate::__term_hand_back(move || {
            std::fs::File::open(&path).ok().map(|mut file| {
                if start > 0 {
                    let _ = file.seek(std::io::SeekFrom::Start(start as u64));
                }

                file
            })
        })
        .await;

        Arc::new(Mutex::new(ReaderState {
            file,
            left: if size > 0 { Some(size as u64) } else { None },
            tail: Vec::new(),
        }))
    }

    // the next chunk, or "" at the end of the stream (or the end of the window). A chunk ends before an incomplete
    // character, held in `tail` for the next one; at the end the held bytes are flushed (as U+FFFD, being incomplete).
    // A chunk that decoded to nothing while bytes were read reads on, so "" only ever means the end
    pub async fn reader_next(stream: Reader) -> String {
        crate::__term_hand_back(move || {
            let mut state = match stream.lock() {
                Ok(state) => state,
                Err(_) => return String::new(),
            };

            loop {
                let want = match state.left {
                    Some(0) => 0,
                    Some(left) => left.min(65536) as usize,
                    None => 65536,
                };
                let mut buffer = vec![0u8; want];
                let count = if want == 0 {
                    0
                } else {
                    match state.file.as_mut() {
                        Some(file) => file.read(&mut buffer).unwrap_or(0),
                        None => 0,
                    }
                };

                if count == 0 {
                    let rest = std::mem::take(&mut state.tail);

                    return String::from_utf8_lossy(&rest).to_string();
                }

                if let Some(left) = state.left.as_mut() {
                    *left = left.saturating_sub(count as u64);
                }

                let mut bytes = std::mem::take(&mut state.tail);
                bytes.extend_from_slice(&buffer[..count]);
                let keep = bytes.len() - incomplete_tail(&bytes);
                state.tail = bytes.split_off(keep);

                if !bytes.is_empty() {
                    return String::from_utf8_lossy(&bytes).to_string();
                }
            }
        })
        .await
    }

    pub async fn reader_next_bytes(stream: Reader) -> Vec<u8> {
        crate::__term_hand_back(move || {
            let mut state = match stream.lock() {
                Ok(state) => state,
                Err(_) => return Vec::new(),
            };

            let want = match state.left {
                Some(0) => return Vec::new(),
                Some(left) => left.min(65536) as usize,
                None => 65536,
            };
            let mut buffer = vec![0u8; want];
            let count = match state.file.as_mut() {
                Some(file) => file.read(&mut buffer).unwrap_or(0),
                None => 0,
            };
            if count == 0 {
                return Vec::new();
            }
            if let Some(left) = state.left.as_mut() {
                *left = left.saturating_sub(count as u64);
            }
            buffer.truncate(count);
            buffer
        })
        .await
    }

    pub async fn reader_close(stream: Reader) {
        crate::__term_hand_back(move || {
            if let Ok(mut state) = stream.lock() {
                state.tail.clear();
                if let Some(mut file) = state.file.take() {
                    let _ = file.flush();
                    drop(file);
                }
            }
        })
        .await
    }

    pub type Writer = Arc<Mutex<Option<std::fs::File>>>;

    pub async fn writer_open(path: String, append: bool) -> Writer {
        let file = crate::__term_hand_back(move || {
            std::fs::OpenOptions::new()
                .create(true)
                .write(true)
                .append(append)
                .truncate(!append)
                .open(&path)
                .ok()
        })
        .await;

        Arc::new(Mutex::new(file))
    }

    pub async fn writer_push(stream: Writer, data: String) {
        crate::__term_hand_back(move || {
            if let Ok(mut guard) = stream.lock() {
                if let Some(held) = guard.as_mut() {
                    let _ = held.write_all(data.as_bytes());
                }
            }
        })
        .await
    }

    pub async fn writer_close(stream: Writer) {
        crate::__term_hand_back(move || {
            if let Ok(mut guard) = stream.lock() {
                if let Some(mut held) = guard.take() {
                    let _ = held.flush();
                    drop(held);
                }
            }
        })
        .await
    }
}
