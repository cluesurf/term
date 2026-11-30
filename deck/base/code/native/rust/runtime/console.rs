mod console {
    // the text as given, flushed, since stdout is line-buffered and a prompt has no newline to flush it
    pub fn write_text(message: String) { use std::io::Write; print!("{}", message); let _ = std::io::stdout().flush(); }
    // bytes as they are, after whatever text print! left in the buffer, flushed so a binary pipe gets them whole
    pub fn write_octets(data: Vec<u8>) { use std::io::Write; let mut out = std::io::stdout().lock(); let _ = out.write_all(&data); let _ = out.flush(); }
    pub fn write_line(message: String) { println!("{}", message); }
    pub fn write_error(message: String) { eprintln!("{}", message); }
}
