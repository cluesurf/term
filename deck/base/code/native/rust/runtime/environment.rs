mod environment {
    pub fn current_directory() -> String {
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
    pub fn get_variable(name: String) -> String {
        std::env::var(&name).unwrap_or_default()
    }
}
