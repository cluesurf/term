// Working directory runtime. Reached only through the public environment API.
mod work_directory {
    pub fn get() -> String {
        std::env::current_dir()
            .map(|p| {
                let text = p.to_string_lossy().to_string();
                #[cfg(windows)]
                {
                    return text.replace('\\', "/");
                }
                #[cfg(not(windows))]
                text
            })
            .unwrap_or_default()
    }

    pub fn set(path: String) {
        let _ = std::env::set_current_dir(&path);
    }
}
