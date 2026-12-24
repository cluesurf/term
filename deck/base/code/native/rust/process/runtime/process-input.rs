// Rust standard input as bytes handed back to the runtime worker pool via
// `crate::__term_hand_back`. Takes up to 64 KiB that has arrived, retrying
// on `EINTR`, and returns empty bytes on EOF or error. Reached only through
// `@fate/base/process/input`.
mod process_input {
    pub async fn read_chunk() -> Vec<u8> {
        crate::__term_hand_back(|| {
            use std::io::Read;
            let mut bytes = vec![0u8; 65536];
            loop {
                match std::io::stdin().lock().read(&mut bytes) {
                    Ok(count) => {
                        bytes.truncate(count);
                        return bytes;
                    }
                    Err(problem) if problem.kind() == std::io::ErrorKind::Interrupted => continue,
                    Err(_) => return Vec::new(),
                }
            }
        })
        .await
    }
}
