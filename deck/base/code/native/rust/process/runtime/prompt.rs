// Line reading for the rust target, over standard input read by the program's own loop. The reader is held rather
// than rebuilt per call, because it keeps whatever it read past the newline: build a new one each time and the second
// line is the one the first read already swallowed.
//
// A wait for a line holds no pool worker (items 1153, 2141), as on node, whose readline over a terminal or a pipe is
// not on libuv's pool. Standard input is asked with poll(2), timeout 0, whether a read would wait, and only read once
// it would not, so its descriptor is never set non-blocking: that flag lives on the open file the shell shares with the
// program, and would be left on the shell's terminal. A read that would wait answers pending and notes the descriptor
// with the loop (`__term_wait_ready`), whose wait is kqueue on darwin and epoll on linux, so a quiet standard input
// costs no wakeups and is read as soon as it is ready. tokio's asynchronous stdin ran its read on tokio's blocking pool,
// which a program built as `term make --build` builds does not have (Term's loop has no tokio runtime), so the first
// line read panicked. How each kind of standard input is read is `Way` (item 2141, trap T-2141).
//
// Reached only through the public process/line API.
mod prompt {
    use std::cell::RefCell;
    use std::rc::Rc;

    // how standard input is read (item 2141, trap T-2141):
    //   Ready   a terminal, an anonymous pipe or a socket: asked of poll(2) with no wait, and when a read would wait,
    //           noted with the loop, which waits in kqueue (darwin) or epoll (linux) and sees data and the end alike
    //   Direct  a regular file or a device that is not a terminal (/dev/null): read at once, never noted, since such a
    //           read never waits for long, and the loop's wait cannot hold it (kqueue refuses /dev/null and never fires
    //           at a file's end, epoll refuses both)
    //   Handed  a named FIFO on darwin alone: no readiness API there reports its end (poll, select and kqueue all miss
    //           it, T-1163, T-2141), so each read is HANDED BACK to the pool as one blocking read
    //           (note/project/term/decision/001-native-work-hands-back-to-the-loop.md), which sees the end
    #[allow(dead_code)]
    #[derive(Clone, Copy, PartialEq)]
    enum Way {
        Ready,
        Direct,
        Handed,
    }

    // what was read past the last line answered, whether standard input has ended, and how it is read
    #[allow(dead_code)]
    pub struct Input {
        bytes: Vec<u8>,
        ended: bool,
        way: Way,
    }

    pub type Tool = Rc<RefCell<Input>>;

    pub async fn line_open() -> Tool {
        Rc::new(RefCell::new(Input {
            bytes: Vec::new(),
            ended: false,
            way: way_of_input(),
        }))
    }

    // the kind of standard input, by fstat. A named FIFO and an anonymous pipe both fstat as S_IFIFO: a named one has a
    // link in its filesystem (nlink 1 or more), a pipe none (nlink 0). No standard input at all (fstat refused) is read
    // at once, and the read's error ends it
    #[cfg(unix)]
    fn way_of_input() -> Way {
        let mut stat: libc::stat = unsafe { std::mem::zeroed() };
        if unsafe { libc::fstat(0, &mut stat) } != 0 {
            return Way::Direct;
        }
        let kind = stat.st_mode & libc::S_IFMT;
        if kind == libc::S_IFIFO {
            if cfg!(target_vendor = "apple") && stat.st_nlink >= 1 {
                return Way::Handed;
            }
            return Way::Ready;
        }
        if kind == libc::S_IFSOCK || (kind == libc::S_IFCHR && unsafe { libc::isatty(0) } != 0) {
            return Way::Ready;
        }
        Way::Direct
    }

    // no poll(2) (windows): every read is handed back
    #[cfg(not(unix))]
    fn way_of_input() -> Way {
        Way::Handed
    }

    pub async fn line_ask(tool: Tool, prompt: String) -> String {
        use std::io::Write;

        let mut out = std::io::stdout();
        let _ = out.write_all(prompt.as_bytes());
        let _ = out.flush();

        line_read(tool).await
    }

    // a line as the public API gives it: without its newline, or "" for bytes that are not UTF-8
    fn text_of(line: Vec<u8>) -> String {
        match String::from_utf8(line) {
            Ok(text) => text.trim_end_matches('\n').trim_end_matches('\r').to_string(),
            Err(_) => String::new(),
        }
    }

    // one read of standard input. `ask`: asked of poll(2) first, and while a read would wait, standard input is noted
    // with the loop and the read is pending. Without `ask` (Direct) it reads at once
    #[cfg(unix)]
    struct Arrival<'a> {
        chunk: &'a mut [u8],
        ask: bool,
    }

    #[cfg(unix)]
    impl std::future::Future for Arrival<'_> {
        type Output = std::io::Result<usize>;
        fn poll(
            self: std::pin::Pin<&mut Self>,
            cx: &mut std::task::Context<'_>,
        ) -> std::task::Poll<std::io::Result<usize>> {
            let this = self.get_mut();
            loop {
                if this.ask {
                    let mut asked = libc::pollfd {
                        fd: 0,
                        events: libc::POLLIN,
                        revents: 0,
                    };
                    // any answer at all (data, the end, a hang-up, a closed descriptor) means a read does not wait
                    let ready = unsafe { libc::poll(&mut asked, 1, 0) };
                    if ready == 0 {
                        // the loop waits on standard input beside every other descriptor, a hand-back and the next
                        // timer, and this read asks again on the round after it wakes
                        crate::__term_wait_ready(0, false);
                        cx.waker().wake_by_ref();
                        return std::task::Poll::Pending;
                    }
                    if ready < 0 {
                        let error = std::io::Error::last_os_error();
                        if error.kind() == std::io::ErrorKind::Interrupted {
                            continue;
                        }
                        crate::__term_progressed();
                        return std::task::Poll::Ready(Err(error));
                    }
                }
                let count = unsafe {
                    libc::read(0, this.chunk.as_mut_ptr() as *mut libc::c_void, this.chunk.len())
                };
                if count < 0 {
                    let error = std::io::Error::last_os_error();
                    if error.kind() == std::io::ErrorKind::Interrupted {
                        continue;
                    }
                    crate::__term_progressed();
                    return std::task::Poll::Ready(Err(error));
                }
                crate::__term_progressed();
                return std::task::Poll::Ready(Ok(count as usize));
            }
        }
    }

    // the line without its newline, or "" at the end of input. A last line with no newline is answered as a line,
    // and the read after it is "". `ended` stays set, so every later read answers "" without reading again (item
    // 1163), though a terminal after Ctrl-D or a FIFO a second writer opens would give more
    #[cfg(unix)]
    pub async fn line_read(tool: Tool) -> String {
        let mut chunk = vec![0u8; 8192];
        loop {
            let way = {
                let mut input = tool.borrow_mut();
                if let Some(at) = input.bytes.iter().position(|byte| *byte == b'\n') {
                    let line: Vec<u8> = input.bytes.drain(..=at).collect();
                    return text_of(line);
                }
                if input.ended {
                    return text_of(std::mem::take(&mut input.bytes));
                }
                input.way
            };
            let arrived: std::io::Result<Vec<u8>> = if way == Way::Handed {
                crate::__term_hand_back(|| {
                    let mut chunk = vec![0u8; 8192];
                    loop {
                        let count = unsafe {
                            libc::read(0, chunk.as_mut_ptr() as *mut libc::c_void, chunk.len())
                        };
                        if count >= 0 {
                            chunk.truncate(count as usize);
                            return Ok(chunk);
                        }
                        let error = std::io::Error::last_os_error();
                        if error.kind() != std::io::ErrorKind::Interrupted {
                            return Err(error);
                        }
                    }
                })
                .await
            } else {
                Arrival {
                    chunk: &mut chunk,
                    ask: way == Way::Ready,
                }
                .await
                .map(|count| chunk[..count].to_vec())
            };
            let mut input = tool.borrow_mut();
            match arrived {
                Ok(bytes) if bytes.is_empty() => input.ended = true,
                Err(_) => input.ended = true,
                Ok(bytes) => input.bytes.extend_from_slice(&bytes),
            }
        }
    }

    // no poll(2): the blocking read on the runtime's pool. std's standard input is one buffered reader for the
    // whole process, so nothing is lost between two calls. Once a read met the end (or an error), every later read
    // answers "" without reading again (item 1163), as the unix read does: a console after Ctrl-Z would otherwise
    // give more lines after the end
    #[cfg(not(unix))]
    pub async fn line_read(tool: Tool) -> String {
        if tool.borrow().ended {
            return String::new();
        }
        let line = crate::__term_hand_back(|| {
            let mut line = String::new();
            match std::io::stdin().read_line(&mut line) {
                Ok(0) | Err(_) => None,
                Ok(_) => Some(line.trim_end_matches('\n').trim_end_matches('\r').to_string()),
            }
        })
        .await;
        match line {
            Some(line) => line,
            None => {
                tool.borrow_mut().ended = true;
                String::new()
            }
        }
    }

    // standard input is not ours to close: the tool is dropped, the descriptor stays as the process found it
    pub async fn line_close(_tool: Tool) {}
}
