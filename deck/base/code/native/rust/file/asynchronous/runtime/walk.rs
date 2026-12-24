// Minimal single-level asynchronous directory wrapper for Rust over `std::fs`
// handed back to the loop (`crate::__term_hand_back`). Recursive traversal,
// relative path joining, and depth limits live once in pure Term
// (`@fate/base/file/asynchronous/walk`).
mod walk_file {
    pub async fn dir_make(path: String) {
        crate::__term_hand_back(move || {
            let _ = std::fs::create_dir_all(&path);
        })
        .await
    }

    pub async fn dir_entries(path: String) -> Vec<String> {
        crate::__term_hand_back(move || {
            let mut out = Vec::new();
            let entries = match std::fs::read_dir(&path) {
                Ok(entries) => entries,
                Err(_) => return out,
            };
            for entry in entries.flatten() {
                let kind = match entry.file_type() {
                    Ok(ft) if ft.is_dir() => "directory",
                    Ok(ft) if ft.is_symlink() => "link",
                    Ok(ft) if ft.is_file() => "file",
                    Ok(_) => "other",
                    Err(_) => continue,
                };
                out.push(entry.file_name().to_string_lossy().to_string());
                out.push(kind.to_string());
            }
            out
        })
        .await
    }
}
