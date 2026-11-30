// The copy of one file's bytes of @term/base/file/copy for the rust target, over `std::fs`, never awaiting. It answers
// a list of text, the refusal (refusal.rs: the code name, empty when carried out, the step and the host text), which
// the public module raises as `failure` worded in Term (term/compiler decision 021 points 2, 4 and 1b).
//
// The steps are libuv's uv_fs_copyfile, which node's copyFileSync runs: the source opened (links followed) and its
// stat read, a target that is the source itself (same device and inode) left as it is, the target opened for writing,
// made with the source's mode and cut to nothing, the bytes copied, and the source's mode set on it. Every refusal is
// the one step node names, `copyfile`.
//
// Reached only through the public file/copy API.
mod byte_copy {
    // runtime-include: refusal.rs

    pub fn copy_file_bytes(from: String, to: String) -> Vec<String> {
        let mut source = match std::fs::File::open(&from) {
            Ok(file) => file,
            Err(failure) => return refused(&failure, "copyfile"),
        };
        let found = match source.metadata() {
            Ok(found) => found,
            Err(failure) => return refused(&failure, "copyfile"),
        };
        if same_file(&found, &to) {
            return carried();
        }
        let mut target = match open_target(&to, &found) {
            Ok(file) => file,
            Err(failure) => return refused(&failure, "copyfile"),
        };
        if let Err(failure) = std::io::copy(&mut source, &mut target) {
            return refused(&failure, "copyfile");
        }
        if let Err(failure) = target.set_permissions(found.permissions()) {
            return refused(&failure, "copyfile");
        }
        carried()
    }

    #[cfg(unix)]
    fn same_file(found: &std::fs::Metadata, to: &str) -> bool {
        use std::os::unix::fs::MetadataExt;
        match std::fs::metadata(to) {
            Ok(there) => there.dev() == found.dev() && there.ino() == found.ino(),
            Err(_) => false,
        }
    }

    #[cfg(not(unix))]
    fn same_file(_found: &std::fs::Metadata, to: &str) -> bool {
        let _ = to;
        false
    }

    #[cfg(unix)]
    fn open_target(to: &str, found: &std::fs::Metadata) -> std::io::Result<std::fs::File> {
        use std::os::unix::fs::{OpenOptionsExt, PermissionsExt};
        std::fs::OpenOptions::new()
            .write(true)
            .create(true)
            .truncate(true)
            .mode(found.permissions().mode() & 0o7777)
            .open(to)
    }

    #[cfg(not(unix))]
    fn open_target(to: &str, _found: &std::fs::Metadata) -> std::io::Result<std::fs::File> {
        std::fs::OpenOptions::new().write(true).create(true).truncate(true).open(to)
    }
}
