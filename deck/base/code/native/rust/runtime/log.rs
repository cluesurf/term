mod log {
    use std::cell::RefCell;
    use std::io::Write;

    thread_local! {
        static LOG_CONTEXT_STACK: RefCell<Vec<i64>> = const { RefCell::new(Vec::new()) };
    }

    pub fn write_info(message: String) {
        eprintln!("{}", message);
    }

    pub fn write_warn(message: String) {
        eprintln!("{}", message);
    }

    pub fn write_error(message: String) {
        eprintln!("{}", message);
    }

    pub fn write_debug(message: String) {
        eprintln!("{}", message);
    }

    pub fn write_line(stream: String, message: String) {
        if stream == "stdout" {
            println!("{}", message);
        } else {
            eprintln!("{}", message);
        }
    }

    pub fn flush_stream() {
        let _ = std::io::stdout().flush();
        let _ = std::io::stderr().flush();
    }

    pub fn is_browser_environment() -> bool {
        false
    }

    pub fn default_log_mode() -> String {
        "pretty".to_string()
    }

    pub fn write_browser_event(event_json: String) {
        eprintln!("{}", event_json);
    }

    pub fn context_slot() -> i64 {
        LOG_CONTEXT_STACK.with(|stack| *stack.borrow().last().unwrap_or(&0))
    }

    pub fn context_push(slot: i64) -> i64 {
        LOG_CONTEXT_STACK.with(|stack| {
            let mut borrowed = stack.borrow_mut();
            let previous = *borrowed.last().unwrap_or(&0);
            borrowed.push(slot);
            previous
        })
    }

    pub fn context_pop(_previous: i64) {
        LOG_CONTEXT_STACK.with(|stack| {
            stack.borrow_mut().pop();
        });
    }
}
