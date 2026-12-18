// Crash-safe atomic file write primitives over Rust `std::fs` (exclusive staging create,
// write_all, sync_all, atomic rename, directory sync, and quiet unlink).
mod system_atomic {
    use std::io::Write;

    pub fn write_and_sync_file(path: impl AsRef<str>, payload: impl AsRef<[u8]>) -> String {
        match std::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(path.as_ref())
        {
            Ok(mut file) => match file
                .write_all(payload.as_ref())
                .and_then(|_| file.sync_all())
            {
                Ok(()) => String::new(),
                Err(error) => error.to_string(),
            },
            Err(error) => error.to_string(),
        }
    }

    pub fn read_file_bytes(path: impl AsRef<str>) -> Vec<u8> {
        std::fs::read(path.as_ref()).unwrap_or_default()
    }

    pub fn path_exists(path: impl AsRef<str>) -> bool {
        std::path::Path::new(path.as_ref()).exists()
    }

    pub fn rename_path(source_path: impl AsRef<str>, target_path: impl AsRef<str>) -> String {
        match std::fs::rename(source_path.as_ref(), target_path.as_ref()) {
            Ok(()) => String::new(),
            Err(error) => error.to_string(),
        }
    }

    pub fn fsync_directory(directory_path: impl AsRef<str>) -> bool {
        match std::fs::File::open(directory_path.as_ref()) {
            Ok(directory) => directory.sync_all().is_ok(),
            Err(_) => false,
        }
    }

    pub fn unlink_quiet(path: impl AsRef<str>) {
        let _ = std::fs::remove_file(path.as_ref());
    }
}
