mod path {
    use std::path::Path;
    pub fn join(base: String, name: String) -> String {
        Path::new(&base).join(&name).to_string_lossy().to_string()
    }
    // as node's dirname answers: the root's directory is the root, and a bare name's or the empty text's is `.`.
    // Path::parent has none for `/` (or `//`) or the empty text and answers the empty text for a bare name, and the
    // empty text sent a walk up the folders on into the working directory (items 1807 and 1821)
    pub fn directory(target: String) -> String {
        match Path::new(&target).parent() {
            Some(p) if !p.as_os_str().is_empty() => p.to_string_lossy().to_string(),
            None if target.starts_with('/') => "/".to_string(),
            None if Path::new(&target).is_absolute() => target,
            _ => ".".to_string(),
        }
    }
    pub fn file_name(target: String) -> String {
        Path::new(&target).file_name().map(|p| p.to_string_lossy().to_string()).unwrap_or_default()
    }
    pub fn file_extension(target: String) -> String {
        Path::new(&target).extension().map(|p| format!(".{}", p.to_string_lossy())).unwrap_or_default()
    }
    pub fn is_absolute(target: String) -> bool {
        Path::new(&target).is_absolute()
    }
}
