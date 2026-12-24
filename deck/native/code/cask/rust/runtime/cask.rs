// The cask runtime for Linux and Windows, provided to Term via <global:cask> (docked `name cask`), so the module IS
// the binding and the native module calls `cask::open_window(title, width, height)`. One file, two toolkits under
// `cfg`: GTK4 with WebKitGTK 6 on Linux, Win32 with WebView2 on Windows. The shape is the Swift runtime's
// (deck/native/code/cask/swift/runtime/cask.swift): a window handle, a WebView, a script message handler that
// receives `window.term.post`, an asynchronous message handler whose reply goes back as `window.term.reply(text)`,
// and an event loop. On any other platform the functions are stubs, so the Term program still typechecks there
// (`cargo check` on a Mac holds the emitted program to these signatures before a Linux box builds it).
//
// Asynchronous handlers run on the UI thread. On Linux, glib's main context is the executor. On Windows there is no
// executor in Win32, so a small one lives here: a task list polled on a custom window message, whose waker posts
// that message. The stdlib's asynchronous natives (tokio's fs) run against a tokio runtime this thread has entered;
// their blocking work runs on tokio's pool and wakes the UI-thread task through the same wakers.
//
// CASK_TRACE=1 in the environment prints every message and reply. Design: note/project/term/cask/readme.md.
#[allow(dead_code)]
mod cask {
    use std::future::Future;
    use std::pin::Pin;
    use std::rc::Rc;

    // the Term handler for a message: `like task / wait true / take message, like text / like text`
    pub type Handler = Rc<dyn Fn(String) -> Pin<Box<dyn Future<Output = String>>>>;
    // `like task / like void`
    pub type Ready = Rc<dyn Fn() -> ()>;

    fn trace() -> bool {
        std::env::var_os("CASK_TRACE").is_some()
    }

    // a JavaScript string literal for a text
    fn quote(text: &str) -> String {
        serde_json::to_string(text).unwrap_or_else(|_| "\"\"".to_string())
    }

    // Extract scheme://authority origin from a URL (lowercase scheme and host)
    fn extract_origin(url: &str) -> Option<String> {
        let scheme_end = url.find("://")?;
        let scheme = &url[..scheme_end];
        if scheme.is_empty() || !scheme.chars().all(|c| c.is_ascii_alphanumeric() || c == '+' || c == '-' || c == '.') {
            return None;
        }
        let rest = &url[scheme_end + 3..];
        let auth_end = rest.find(|c| c == '/' || c == '?' || c == '#').unwrap_or(rest.len());
        let authority = &rest[..auth_end];
        if authority.is_empty() || authority.contains('@') {
            return None;
        }
        Some(format!("{}://{}", scheme.to_ascii_lowercase(), authority.to_ascii_lowercase()))
    }

    fn hex_nibble(byte: u8) -> Option<u8> {
        match byte {
            b'0'..=b'9' => Some(byte - b'0'),
            b'a'..=b'f' => Some(byte - b'a' + 10),
            b'A'..=b'F' => Some(byte - b'A' + 10),
            _ => None,
        }
    }

    fn percent_decode_bytes(input: &str) -> Option<Vec<u8>> {
        let raw = input.as_bytes();
        let mut out = Vec::with_capacity(raw.len());
        let mut index = 0usize;
        while index < raw.len() {
            if raw[index] == b'%' {
                if index + 2 >= raw.len() {
                    return None;
                }
                let high = hex_nibble(raw[index + 1])?;
                let low = hex_nibble(raw[index + 2])?;
                let decoded = (high << 4) | low;
                if decoded == 0 {
                    return None;
                }
                out.push(decoded);
                index += 3;
            } else {
                if raw[index] == 0 {
                    return None;
                }
                out.push(raw[index]);
                index += 1;
            }
        }
        Some(out)
    }

    fn file_uri_to_path(uri: &str) -> Option<std::path::PathBuf> {
        if uri.len() < 7 || !uri[..7].eq_ignore_ascii_case("file://") {
            return None;
        }
        let after_scheme = &uri[7..];
        let without_qf = after_scheme
            .split(|c| c == '?' || c == '#')
            .next()
            .unwrap_or("");
        let path_part = if without_qf.starts_with('/') {
            without_qf
        } else if without_qf.len() >= 10 && without_qf[..10].eq_ignore_ascii_case("localhost/") {
            &without_qf[9..]
        } else {
            return None;
        };
        let decoded_bytes = percent_decode_bytes(path_part)?;
        let decoded = String::from_utf8(decoded_bytes).ok()?;
        if decoded.contains('\\') || decoded.contains('\0') {
            return None;
        }
        let path = std::path::PathBuf::from(&decoded);
        for component in path.components() {
            if matches!(component, std::path::Component::ParentDir) {
                return None;
            }
        }
        Some(path)
    }

    fn normalize_file_prefix(path: &str) -> String {
        let canonical = std::fs::canonicalize(path)
            .map(|p| p.to_string_lossy().to_string())
            .unwrap_or_else(|_| path.to_string());
        let trimmed = canonical.trim_end_matches('/');
        format!("file://{}/", trimmed)
    }

    fn is_valid_app_name(name: &str) -> bool {
        !name.is_empty()
            && name != "."
            && name != ".."
            && !name.contains("..")
            && name
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'.' || b == b'_' || b == b'-')
    }

    fn is_navigation_allowed(
        uri: &str,
        allowed_bundle_prefix: Option<&str>,
        allowed_origin: Option<&str>,
    ) -> bool {
        if uri == "about:blank" {
            return true;
        }
        if uri.contains('\0') || uri.contains('\r') || uri.contains('\n') {
            return false;
        }
        if let Some(prefix) = allowed_bundle_prefix {
            if let Some(root_raw) = prefix.strip_prefix("file://").map(|s| s.trim_end_matches('/')) {
                if let (Some(target_path), Ok(canonical_root)) =
                    (file_uri_to_path(uri), std::fs::canonicalize(root_raw))
                {
                    if let Ok(canonical_target) = std::fs::canonicalize(&target_path) {
                        if canonical_target.starts_with(&canonical_root) {
                            return true;
                        }
                    }
                }
            }
        }
        if let Some(origin) = allowed_origin {
            if let Some(found) = extract_origin(uri) {
                if (found.starts_with("https://") || found.starts_with("http://"))
                    && found == origin
                {
                    return true;
                }
            }
        }
        false
    }

    // the object the page finds at document start. `post` is the one platform-specific line: how a string reaches
    // the native side. The page-side runtime (deck/seed/code/native/webview/runtime/bridge.ts) builds on this. The
    // object is frozen and `window.term` is non-writable/non-configurable; `onReply` and `onPush` are write-once.
    fn bridge_shim(post: &str) -> String {
        format!(
            "(function () {{\n\
              var replyHandler = null;\n\
              var pushHandler = null;\n\
              var term = {{\n\
                post: function (text) {{ {post} }},\n\
                reply: function (message) {{ if (replyHandler) {{ replyHandler(message) }} }},\n\
                push: function (name, text) {{ if (pushHandler) {{ pushHandler(name, text) }} }},\n\
                get onReply() {{ return replyHandler }},\n\
                set onReply(fn) {{ if (replyHandler === null && typeof fn === 'function') {{ replyHandler = fn }} }},\n\
                get onPush() {{ return pushHandler }},\n\
                set onPush(fn) {{ if (pushHandler === null && typeof fn === 'function') {{ pushHandler = fn }} }}\n\
              }};\n\
              Object.freeze(term.post);\n\
              Object.freeze(term.reply);\n\
              Object.freeze(term.push);\n\
              Object.freeze(term);\n\
              Object.defineProperty(window, 'term', {{ value: term, writable: false, configurable: false, enumerable: true }});\n\
              window.addEventListener('error', function (event) {{\n\
                term.post(JSON.stringify({{ id: '', command: 'cask_log', arguments: {{ text: 'error: ' + (event.message || String(event.error)) + ' at ' + (event.filename || '?') + ':' + (event.lineno || 0) }} }}))\n\
              }});\n\
              window.addEventListener('unhandledrejection', function (event) {{\n\
                var reason = event.reason;\n\
                term.post(JSON.stringify({{ id: '', command: 'cask_log', arguments: {{ text: 'unhandled rejection: ' + (reason && reason.message ? reason.message + '\\n' + reason.stack : String(reason)) }} }}))\n\
              }});\n\
            }})();\n"
        )
    }

    // the process leaves with the status the page asked for. The line is what a harness reads when the status
    // itself is out of reach (a device's log)
    pub fn exit(status: i64) -> () {
        use std::io::Write;
        println!("cask exit {}", status);
        let _ = std::io::stdout().flush();
        std::process::exit(status as i32)
    }

    // the app's own read-only files. Linux: `<app>/bin/<name>` sits beside `<app>/resources`. Windows:
    // `<app>/<name>.exe` beside `<app>/resources`. `term make` lays both out this way
    pub fn bundle_path() -> String {
        if trace() {
            eprintln!("cask: bundle path asked");
        }
        let exe = std::env::current_exe().unwrap_or_default();
        let directory = exe.parent().map(|p| p.to_path_buf()).unwrap_or_default();
        let beside = directory.join("resources");
        if beside.is_dir() {
            return beside.to_string_lossy().to_string();
        }
        directory
            .parent()
            .map(|p| p.join("resources"))
            .unwrap_or(beside)
            .to_string_lossy()
            .to_string()
    }

    // a directory of the app's own, named `name`, for what it keeps between runs. Linux: `$XDG_DATA_HOME/<name>`,
    // which is `~/.local/share/<name>` by default. Windows: `%APPDATA%\<name>`
    pub fn data_path(name: String) -> String {
        if !is_valid_app_name(&name) {
            return String::new();
        }
        let base = if cfg!(windows) {
            std::env::var_os("APPDATA").map(std::path::PathBuf::from)
        } else {
            std::env::var_os("XDG_DATA_HOME")
                .map(std::path::PathBuf::from)
                .or_else(|| std::env::var_os("HOME").map(|home| std::path::PathBuf::from(home).join(".local/share")))
        };
        let directory = base.unwrap_or_else(std::env::temp_dir).join(name);
        let _ = std::fs::create_dir_all(&directory);
        directory.to_string_lossy().to_string()
    }

    // the person's home directory, which a scope's `$home` names (app-scope): `HOME`, or `USERPROFILE` on Windows
    pub fn home_path() -> String {
        let key = if cfg!(windows) { "USERPROFILE" } else { "HOME" };
        std::env::var(key).unwrap_or_default()
    }

    // ---- Linux: GTK4 and WebKitGTK 6 ----

    #[cfg(target_os = "linux")]
    mod imp {
        use super::{
            bridge_shim, extract_origin, is_navigation_allowed, normalize_file_prefix, quote, trace, Handler, Ready,
        };
        use gtk4 as gtk;
        use gtk::gio;
        use gtk::glib;
        use gtk::prelude::*;
        use std::cell::{Cell, RefCell};
        use std::rc::Rc;
        use webkit6::prelude::*;

        pub struct Inner {
            window: gtk::Window,
            webview: webkit6::WebView,
            handler: RefCell<Option<Handler>>,
            ready: RefCell<Option<Ready>>,
            // what runs when this window closes (native-dom-0030)
            closed: RefCell<Vec<Ready>>,
            // incremented on every load/navigation so stale async replies are dropped
            page_generation: Cell<u64>,
            allowed_bundle_prefix: RefCell<Option<String>>,
            allowed_origin: RefCell<Option<String>>,
        }

        // the opaque handle Term holds: `dock type / load <cask::CaskWindow>, name window`
        #[derive(Clone)]
        pub struct CaskWindow(Rc<Inner>);

        thread_local! {
            static MAIN_LOOP: RefCell<Option<glib::MainLoop>> = RefCell::new(None);
            // how many windows are open: the process ends with the last one, not the first
            static OPEN: RefCell<usize> = RefCell::new(0);
        }


        pub fn open_window(title: String, width: i64, height: i64) -> CaskWindow {
            gtk::init().expect("cask: GTK could not start. Is there a display? (a test runs under xvfb-run)");
            let manager = webkit6::UserContentManager::new();
            manager.register_script_message_handler("term", None);
            let shim = webkit6::UserScript::new(
                &bridge_shim("window.webkit.messageHandlers.term.postMessage(String(text))"),
                webkit6::UserContentInjectedFrames::TopFrame,
                webkit6::UserScriptInjectionTime::Start,
                &[],
                &[],
            );
            manager.add_script(&shim);
            let webview = webkit6::WebView::builder().user_content_manager(&manager).build();
            if let Some(settings) = WebViewExt::settings(&webview) {
                // Disable cross-file and universal file URL access so a local bundle cannot read arbitrary files
                settings.set_allow_file_access_from_file_urls(false);
                settings.set_allow_universal_access_from_file_urls(false);
            }
            let window = gtk::Window::builder()
                .title(title.as_str())
                .default_width(width as i32)
                .default_height(height as i32)
                .build();
            window.set_child(Some(&webview));
            let handle = CaskWindow(Rc::new(Inner {
                window,
                webview: webview.clone(),
                handler: RefCell::new(None),
                ready: RefCell::new(None),
                closed: RefCell::new(Vec::new()),
                page_generation: Cell::new(0),
                allowed_bundle_prefix: RefCell::new(None),
                allowed_origin: RefCell::new(None),
            }));
            OPEN.with(|open| *open.borrow_mut() += 1);
            let receiver = handle.clone();
            manager.connect_script_message_received(Some("term"), move |_, value| {
                receiver.receive(value.to_str().to_string());
            });
            let nav_guard = handle.clone();
            webview.connect_decide_policy(move |_, decision, decision_type| {
                if matches!(
                    decision_type,
                    webkit6::PolicyDecisionType::NavigationAction | webkit6::PolicyDecisionType::NewWindowAction
                ) {
                    if let Ok(nav) = decision.clone().downcast::<webkit6::NavigationPolicyDecision>() {
                        let uri = nav
                            .navigation_action()
                            .and_then(|mut action| action.request())
                            .and_then(|request| request.uri())
                            .map(|u| u.to_string())
                            .unwrap_or_default();
                        let allowed_prefix = nav_guard.0.allowed_bundle_prefix.borrow();
                        let allowed_origin = nav_guard.0.allowed_origin.borrow();
                        if !is_navigation_allowed(
                            &uri,
                            allowed_prefix.as_deref(),
                            allowed_origin.as_deref(),
                        ) {
                            if trace() {
                                eprintln!("cask: blocked navigation to {}", uri);
                            }
                            decision.ignore();
                            return true;
                        }
                    }
                }
                false
            });
            let loaded = handle.clone();
            webview.connect_load_changed(move |_, event| {
                if event == webkit6::LoadEvent::Committed {
                    loaded.0.page_generation.set(loaded.0.page_generation.get().wrapping_add(1));
                }
                if event == webkit6::LoadEvent::Finished {
                    let ready = loaded.0.ready.borrow().clone();
                    if let Some(ready) = ready {
                        ready();
                    }
                }
            });
            // this window's `on-close` handlers, then the process ends if it was the last one open (native-dom-0030)
            let closing = handle.clone();
            handle.0.window.connect_close_request(move |_| {
                let handlers = std::mem::take(&mut *closing.0.closed.borrow_mut());
                for handler in handlers {
                    handler();
                }
                let left = OPEN.with(|open| {
                    let mut open = open.borrow_mut();
                    *open = open.saturating_sub(1);
                    *open
                });
                if left == 0 {
                    quit();
                }
                glib::Propagation::Proceed
            });
            // GTK has no off-screen window and a WebView renders only once its window is realised, so the window is
            // shown now. A test runs under xvfb-run, where nothing is on a desk to disturb
            handle.0.window.set_visible(true);
            handle
        }

        impl CaskWindow {
            fn receive(&self, text: String) {
                if trace() {
                    println!("cask <- {}", text);
                }
                let handler = self.0.handler.borrow().clone();
                let Some(handler) = handler else { return };
                let inner = self.0.clone();
                let generation = inner.page_generation.get();
                glib::MainContext::default().spawn_local(async move {
                    let reply = handler(text).await;
                    if inner.page_generation.get() != generation {
                        return;
                    }
                    if trace() {
                        println!("cask -> {}", reply);
                    }
                    inner.webview.evaluate_javascript(
                        &format!("window.term.reply(JSON.parse({}))", quote(&reply)),
                        None,
                        None,
                        gio::Cancellable::NONE,
                        |_| {},
                    );
                });
            }

            fn eval(&self, script: &str) {
                self.0.webview.evaluate_javascript(script, None, None, gio::Cancellable::NONE, |_| {});
            }
        }

        pub fn load_bundle(handle: CaskWindow, path: String) -> () {
            let prefix = normalize_file_prefix(&path);
            let root_trimmed = prefix.strip_prefix("file://").unwrap_or(&path).trim_end_matches('/');
            *handle.0.allowed_bundle_prefix.borrow_mut() = Some(prefix.clone());
            *handle.0.allowed_origin.borrow_mut() = None;
            handle.0.page_generation.set(handle.0.page_generation.get().wrapping_add(1));
            handle.0.webview.load_uri(&format!("file://{}/index.html", root_trimmed));
        }

        pub fn load_url(handle: CaskWindow, url: String) -> () {
            *handle.0.allowed_bundle_prefix.borrow_mut() = None;
            *handle.0.allowed_origin.borrow_mut() = extract_origin(&url);
            handle.0.page_generation.set(handle.0.page_generation.get().wrapping_add(1));
            handle.0.webview.load_uri(&url);
        }

        pub fn eval(handle: CaskWindow, script: String) -> () {
            handle.eval(&script);
        }

        pub fn emit(handle: CaskWindow, name: String, text: String) -> () {
            handle.eval(&format!("window.term.push({}, {})", quote(&name), quote(&text)));
        }

        pub fn on_message(handle: CaskWindow, handler: Handler) -> () {
            *handle.0.handler.borrow_mut() = Some(handler);
        }

        pub fn on_ready(handle: CaskWindow, handler: Ready) -> () {
            *handle.0.ready.borrow_mut() = Some(handler);
        }

        // runs when the window closes, by the person or by `close` (native-dom-0030)
        pub fn on_close(handle: CaskWindow, handler: Ready) -> () {
            handle.0.closed.borrow_mut().push(handler);
        }

        // close the window as its close box does: GTK's close request runs the `on-close` handlers
        pub fn close(handle: CaskWindow) -> () {
            handle.0.window.close();
        }

        // the visible part of the page as a PNG at `path`, then `done`
        pub fn snapshot(handle: CaskWindow, path: String, done: Ready) -> () {
            handle.0.webview.snapshot(
                webkit6::SnapshotRegion::Visible,
                webkit6::SnapshotOptions::NONE,
                gio::Cancellable::NONE,
                move |result| {
                    if let Ok(texture) = result {
                        let _ = texture.save_to_png(&path);
                    }
                    done();
                },
            );
        }

        pub fn show(handle: CaskWindow) -> () {
            handle.0.window.set_visible(true);
        }

        pub fn activate(handle: CaskWindow) -> () {
            handle.0.window.present();
        }

        // the event loop, which returns when `quit` is called or the last window closes. A tokio runtime is entered
        // first so the stdlib's asynchronous natives have their pool
        pub fn run() -> () {
            let runtime = tokio::runtime::Builder::new_multi_thread()
                .enable_all()
                .build()
                .expect("cask: the tokio runtime could not start");
            let _entered = runtime.enter();
            let main_loop = glib::MainLoop::new(None, false);
            MAIN_LOOP.with(|slot| *slot.borrow_mut() = Some(main_loop.clone()));
            main_loop.run();
        }

        pub fn quit() -> () {
            MAIN_LOOP.with(|slot| {
                if let Some(main_loop) = slot.borrow().as_ref() {
                    main_loop.quit();
                }
            });
        }
    }

    // ---- Windows: Win32 and WebView2 ----

    #[cfg(windows)]
    mod imp {
        use super::{bridge_shim, extract_origin, is_navigation_allowed, quote, trace, Handler, Ready};
        use std::cell::{Cell, RefCell};
        use std::future::Future;
        use std::pin::Pin;
        use std::rc::Rc;
        use std::sync::Arc;
        use std::task::{Context, Poll, Wake, Waker};
        use webview2_com::Microsoft::Web::WebView2::Win32::*;
        use webview2_com::*;
        use windows::core::{w, Interface, HSTRING, PCWSTR, PWSTR};
        use windows::Win32::Foundation::{E_FAIL, HWND, LPARAM, LRESULT, RECT, WPARAM};
        use windows::Win32::Storage::FileSystem::FILE_ATTRIBUTE_NORMAL;
        use windows::Win32::System::Com::{CoInitializeEx, CoTaskMemFree, COINIT_APARTMENTTHREADED, STGM_CREATE, STGM_WRITE};
        use windows::Win32::System::WinRT::EventRegistrationToken;
        use windows::Win32::System::LibraryLoader::GetModuleHandleW;
        use windows::Win32::UI::Shell::SHCreateStreamOnFileEx;
        use windows::Win32::UI::WindowsAndMessaging::*;

        // the message the executor polls its tasks on
        const WM_CASK_POLL: u32 = WM_APP + 1;

        enum Load {
            Bundle(String),
            Url(String),
        }

        pub struct Inner {
            hwnd: HWND,
            controller: RefCell<Option<ICoreWebView2Controller>>,
            webview: RefCell<Option<ICoreWebView2>>,
            handler: RefCell<Option<Handler>>,
            ready: RefCell<Option<Ready>>,
            // a load asked for before the WebView existed, run the moment it does
            pending: RefCell<Option<Load>>,
            // scripts asked for before the WebView existed
            queued: RefCell<Vec<String>>,
            // what runs when this window closes (native-dom-0030)
            closed: RefCell<Vec<Ready>>,
            // incremented on every load/navigation so stale async replies are dropped
            page_generation: Cell<u64>,
            allowed_origin: RefCell<Option<String>>,
        }

        // the opaque handle Term holds: `dock type / load <cask::CaskWindow>, name window`
        #[derive(Clone)]
        pub struct CaskWindow(Rc<Inner>);

        thread_local! {
            static WINDOWS: RefCell<Vec<CaskWindow>> = RefCell::new(Vec::new());
            static TASKS: RefCell<Vec<Pin<Box<dyn Future<Output = ()>>>>> = RefCell::new(Vec::new());
        }

        // a waker that posts the poll message to the window, so a task woken from tokio's pool is polled on the
        // UI thread. The window handle travels as an integer, which is what it is
        struct PostWaker(isize);

        impl Wake for PostWaker {
            fn wake(self: Arc<Self>) {
                unsafe {
                    let _ = PostMessageW(HWND(self.0 as *mut _), WM_CASK_POLL, WPARAM(0), LPARAM(0));
                }
            }
        }

        fn spawn_local(hwnd: HWND, future: impl Future<Output = ()> + 'static) {
            TASKS.with(|tasks| tasks.borrow_mut().push(Box::pin(future)));
            unsafe {
                let _ = PostMessageW(hwnd, WM_CASK_POLL, WPARAM(0), LPARAM(0));
            }
        }

        // run a future on the UI thread, on this executor. What another native (the update client) uses to call a Term
        // handler back from work it did on its own thread. Polled through the first window; with none open yet, it
        // waits in the task list for the first poll a window makes
        pub fn on_ui(future: impl Future<Output = ()> + 'static) {
            match WINDOWS.with(|windows| windows.borrow().first().map(|window| window.0.hwnd)) {
                Some(hwnd) => spawn_local(hwnd, future),
                None => TASKS.with(|tasks| tasks.borrow_mut().push(Box::pin(future))),
            }
        }

        fn poll_tasks(hwnd: HWND) {
            let waker: Waker = Arc::new(PostWaker(hwnd.0 as isize)).into();
            let mut context = Context::from_waker(&waker);
            let mut tasks = TASKS.with(|tasks| std::mem::take(&mut *tasks.borrow_mut()));
            tasks.retain_mut(|task| task.as_mut().poll(&mut context).is_pending());
            TASKS.with(|slot| {
                let mut slot = slot.borrow_mut();
                tasks.append(&mut slot);
                *slot = tasks;
            });
        }

        fn window_of(hwnd: HWND) -> Option<CaskWindow> {
            WINDOWS.with(|windows| windows.borrow().iter().find(|w| w.0.hwnd == hwnd).cloned())
        }

        unsafe extern "system" fn wndproc(hwnd: HWND, message: u32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
            match message {
                WM_SIZE => {
                    if let Some(window) = window_of(hwnd) {
                        window.fit();
                    }
                    LRESULT(0)
                }
                WM_CASK_POLL => {
                    poll_tasks(hwnd);
                    LRESULT(0)
                }
                WM_CLOSE => {
                    let _ = DestroyWindow(hwnd);
                    LRESULT(0)
                }
                WM_DESTROY => {
                    // this window's `on-close` handlers, then the window leaves the list; the process ends with
                    // the LAST window, not the first (native-dom-0030: a cask may hold two)
                    if let Some(window) = window_of(hwnd) {
                        let handlers = std::mem::take(&mut *window.0.closed.borrow_mut());
                        for handler in handlers {
                            handler();
                        }
                    }
                    let left = WINDOWS.with(|windows| {
                        windows.borrow_mut().retain(|w| w.0.hwnd != hwnd);
                        windows.borrow().len()
                    });
                    if left == 0 {
                        PostQuitMessage(0);
                    }
                    LRESULT(0)
                }
                _ => DefWindowProcW(hwnd, message, wparam, lparam),
            }
        }

        pub fn open_window(title: String, width: i64, height: i64) -> CaskWindow {
            if trace() {
                eprintln!("cask: opening the window");
            }
            unsafe {
                let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
                if trace() {
                    eprintln!("cask: COM initialised");
                }
                let instance = GetModuleHandleW(None).expect("cask: the module handle");
                let class_name = w!("TermCaskWindow");
                let class = WNDCLASSW {
                    lpfnWndProc: Some(wndproc),
                    hInstance: instance.into(),
                    lpszClassName: class_name,
                    hCursor: LoadCursorW(None, IDC_ARROW).unwrap_or_default(),
                    ..Default::default()
                };
                // a second registration fails, harmlessly: the class is already there
                RegisterClassW(&class);
                // off screen and hidden until `show`, like the macOS cask; the WebView runs all the same
                let hwnd = CreateWindowExW(
                    WINDOW_EX_STYLE(0),
                    class_name,
                    &HSTRING::from(title.as_str()),
                    WS_OVERLAPPEDWINDOW,
                    -10000,
                    -10000,
                    width as i32,
                    height as i32,
                    None,
                    None,
                    instance,
                    None,
                )
                .expect("cask: the window");
                if trace() {
                    eprintln!("cask: window created");
                }
                let handle = CaskWindow(Rc::new(Inner {
                    hwnd,
                    controller: RefCell::new(None),
                    webview: RefCell::new(None),
                    handler: RefCell::new(None),
                    ready: RefCell::new(None),
                    pending: RefCell::new(None),
                    queued: RefCell::new(Vec::new()),
                    closed: RefCell::new(Vec::new()),
                    page_generation: Cell::new(0),
                    allowed_origin: RefCell::new(None),
                }));
                WINDOWS.with(|windows| windows.borrow_mut().push(handle.clone()));
                handle.create_webview();
                handle
            }
        }

        impl CaskWindow {
            // the WebView2 environment, then its controller, then the WebView: three callbacks on the UI thread
            fn create_webview(&self) {
                let handle = self.clone();
                let hwnd = self.0.hwnd;
                let environment_done = CreateCoreWebView2EnvironmentCompletedHandler::create(Box::new(
                    move |result, environment| {
                        if let Err(error) = &result {
                            eprintln!("cask: the WebView2 environment failed: {}", error);
                        }
                        result?;
                        if trace() {
                            eprintln!("cask: WebView2 environment ready");
                        }
                        let environment = environment.ok_or_else(|| windows::core::Error::from(E_FAIL))?;
                        let handle = handle.clone();
                        let controller_done = CreateCoreWebView2ControllerCompletedHandler::create(Box::new(
                            move |result, controller| {
                                if let Err(error) = &result {
                                    eprintln!("cask: the WebView2 controller failed: {}", error);
                                }
                                result?;
                                if trace() {
                                    eprintln!("cask: WebView2 controller ready");
                                }
                                let controller = controller.ok_or_else(|| windows::core::Error::from(E_FAIL))?;
                                unsafe {
                                    let webview = controller.CoreWebView2()?;
                                    webview.AddScriptToExecuteOnDocumentCreated(
                                        &HSTRING::from(bridge_shim("window.chrome.webview.postMessage(String(text))")),
                                        &AddScriptToExecuteOnDocumentCreatedCompletedHandler::create(Box::new(|_, _| Ok(()))),
                                    )?;
                                    let receiver = handle.clone();
                                    let mut token = EventRegistrationToken::default();
                                    webview.add_WebMessageReceived(
                                        &WebMessageReceivedEventHandler::create(Box::new(move |_, args| {
                                            if let Some(args) = args {
                                                let mut text = PWSTR::null();
                                                if args.TryGetWebMessageAsString(&mut text).is_ok() {
                                                    let owned = text.to_string().unwrap_or_default();
                                                    CoTaskMemFree(Some(text.0 as *const _));
                                                    receiver.receive(owned);
                                                }
                                            }
                                            Ok(())
                                        })),
                                        &mut token,
                                    )?;
                                    let nav_guard = handle.clone();
                                    webview.add_NavigationStarting(
                                        &NavigationStartingEventHandler::create(Box::new(move |_, args| {
                                            if let Some(args) = args {
                                                let mut uri = PWSTR::null();
                                                if args.Uri(&mut uri).is_ok() {
                                                    let target = uri.to_string().unwrap_or_default();
                                                    CoTaskMemFree(Some(uri.0 as *const _));
                                                    let allowed = nav_guard.0.allowed_origin.borrow();
                                                    if !is_navigation_allowed(&target, None, allowed.as_deref()) {
                                                        if trace() {
                                                            eprintln!("cask: blocked navigation to {}", target);
                                                        }
                                                        let _ = args.SetCancel(true);
                                                        return Ok(());
                                                    }
                                                }
                                                nav_guard
                                                    .0
                                                    .page_generation
                                                    .set(nav_guard.0.page_generation.get().wrapping_add(1));
                                            }
                                            Ok(())
                                        })),
                                        &mut token,
                                    )?;
                                    let loaded = handle.clone();
                                    webview.add_NavigationCompleted(
                                        &NavigationCompletedEventHandler::create(Box::new(move |_, _| {
                                            if trace() {
                                                eprintln!("cask: navigation completed");
                                            }
                                            let ready = loaded.0.ready.borrow().clone();
                                            if let Some(ready) = ready {
                                                ready();
                                            }
                                            Ok(())
                                        })),
                                        &mut token,
                                    )?;
                                    *handle.0.webview.borrow_mut() = Some(webview);
                                    *handle.0.controller.borrow_mut() = Some(controller);
                                }
                                handle.fit();
                                handle.apply_pending();
                                Ok(())
                            },
                        ));
                        unsafe { environment.CreateCoreWebView2Controller(hwnd, &controller_done) }
                    },
                ));
                // the WebView2 user data goes in the app's own data directory, since an installed app's own
                // directory is not writable
                let name = std::env::current_exe()
                    .ok()
                    .and_then(|exe| exe.file_stem().map(|stem| stem.to_string_lossy().to_string()))
                    .unwrap_or_else(|| "TermCask".to_string());
                let data_directory = super::data_path(name);
                if trace() {
                    eprintln!("cask: creating the WebView2 environment, user data in {}", data_directory);
                }
                let data = HSTRING::from(data_directory);
                unsafe {
                    if let Err(error) = CreateCoreWebView2EnvironmentWithOptions(PCWSTR::null(), &data, None, &environment_done) {
                        eprintln!("cask: the WebView2 runtime could not start: {}. Is Microsoft Edge WebView2 installed?", error);
                    }
                }
            }

            // the WebView fills the window's client area
            fn fit(&self) {
                if let Some(controller) = self.0.controller.borrow().as_ref() {
                    unsafe {
                        let mut rect = RECT::default();
                        let _ = GetClientRect(self.0.hwnd, &mut rect);
                        let _ = controller.SetBounds(rect);
                    }
                }
            }

            fn apply_pending(&self) {
                let load = self.0.pending.borrow_mut().take();
                if let (Some(load), Some(webview)) = (load, self.0.webview.borrow().as_ref()) {
                    let url = match load {
                        // Lock the virtual host strictly to the bundle directory itself (never its parent)
                        Load::Bundle(path) => {
                            let bundle = std::path::PathBuf::from(&path);
                            unsafe {
                                match webview.cast::<ICoreWebView2_3>() {
                                    Ok(mapped) => {
                                        if let Err(error) = mapped.SetVirtualHostNameToFolderMapping(
                                            w!("term.cask"),
                                            &HSTRING::from(bundle.to_string_lossy().to_string()),
                                            COREWEBVIEW2_HOST_RESOURCE_ACCESS_KIND_ALLOW,
                                        ) {
                                            eprintln!("cask: the bundle could not be mapped to a host: {}", error);
                                        }
                                    }
                                    Err(error) => eprintln!("cask: this WebView2 has no virtual host mapping: {}", error),
                                }
                            }
                            *self.0.allowed_origin.borrow_mut() = Some("https://term.cask".to_string());
                            "https://term.cask/index.html".to_string()
                        }
                        Load::Url(url) => {
                            *self.0.allowed_origin.borrow_mut() = extract_origin(&url);
                            url
                        }
                    };
                    self.0.page_generation.set(self.0.page_generation.get().wrapping_add(1));
                    if trace() {
                        eprintln!("cask: navigating to {}", url);
                    }
                    unsafe {
                        if let Err(error) = webview.Navigate(&HSTRING::from(url)) {
                            eprintln!("cask: navigation failed: {}", error);
                        }
                    }
                }
                let queued: Vec<String> = std::mem::take(&mut *self.0.queued.borrow_mut());
                for script in queued {
                    self.eval(&script);
                }
            }

            fn receive(&self, text: String) {
                if trace() {
                    println!("cask <- {}", text);
                }
                let handler = self.0.handler.borrow().clone();
                let Some(handler) = handler else { return };
                let this = self.clone();
                let generation = self.0.page_generation.get();
                spawn_local(self.0.hwnd, async move {
                    let reply = handler(text).await;
                    if this.0.page_generation.get() != generation {
                        return;
                    }
                    if trace() {
                        println!("cask -> {}", reply);
                    }
                    this.eval(&format!("window.term.reply(JSON.parse({}))", quote(&reply)));
                });
            }

            fn eval(&self, script: &str) {
                if let Some(webview) = self.0.webview.borrow().as_ref() {
                    unsafe {
                        let _ = webview.ExecuteScript(
                            &HSTRING::from(script),
                            &ExecuteScriptCompletedHandler::create(Box::new(|_, _| Ok(()))),
                        );
                    }
                } else {
                    self.0.queued.borrow_mut().push(script.to_string());
                }
            }

            fn load(&self, load: Load) {
                *self.0.pending.borrow_mut() = Some(load);
                if self.0.webview.borrow().is_some() {
                    self.apply_pending();
                }
            }
        }

        pub fn load_bundle(handle: CaskWindow, path: String) -> () {
            handle.load(Load::Bundle(path));
        }

        pub fn load_url(handle: CaskWindow, url: String) -> () {
            handle.load(Load::Url(url));
        }

        pub fn eval(handle: CaskWindow, script: String) -> () {
            handle.eval(&script);
        }

        pub fn emit(handle: CaskWindow, name: String, text: String) -> () {
            handle.eval(&format!("window.term.push({}, {})", quote(&name), quote(&text)));
        }

        pub fn on_message(handle: CaskWindow, handler: Handler) -> () {
            *handle.0.handler.borrow_mut() = Some(handler);
        }

        pub fn on_ready(handle: CaskWindow, handler: Ready) -> () {
            *handle.0.ready.borrow_mut() = Some(handler);
        }

        // runs when the window closes, by the person or by `close` (native-dom-0030)
        pub fn on_close(handle: CaskWindow, handler: Ready) -> () {
            handle.0.closed.borrow_mut().push(handler);
        }

        // close the window as its close box does: WM_CLOSE, then WM_DESTROY runs the `on-close` handlers
        pub fn close(handle: CaskWindow) -> () {
            unsafe {
                let _ = PostMessageW(handle.0.hwnd, WM_CLOSE, WPARAM(0), LPARAM(0));
            }
        }

        // the page as a PNG at `path`, then `done`
        pub fn snapshot(handle: CaskWindow, path: String, done: Ready) -> () {
            let Some(webview) = handle.0.webview.borrow().clone() else {
                done();
                return;
            };
            unsafe {
                let stream = SHCreateStreamOnFileEx(
                    &HSTRING::from(path),
                    (STGM_CREATE | STGM_WRITE).0,
                    FILE_ATTRIBUTE_NORMAL.0,
                    true,
                    None,
                );
                match stream {
                    Ok(stream) => {
                        let _ = webview.CapturePreview(
                            COREWEBVIEW2_CAPTURE_PREVIEW_IMAGE_FORMAT_PNG,
                            &stream,
                            &CapturePreviewCompletedHandler::create(Box::new(move |_| {
                                done();
                                Ok(())
                            })),
                        );
                    }
                    Err(_) => done(),
                }
            }
        }

        // the window comes on screen, behind whatever is in front, without taking the focus
        pub fn show(handle: CaskWindow) -> () {
            unsafe {
                let _ = SetWindowPos(
                    handle.0.hwnd,
                    None,
                    120,
                    120,
                    0,
                    0,
                    SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_SHOWWINDOW,
                );
            }
        }

        pub fn activate(handle: CaskWindow) -> () {
            show(handle.clone());
            unsafe {
                let _ = SetForegroundWindow(handle.0.hwnd);
            }
        }

        // the message loop, which returns when `quit` is called or the window is destroyed. A tokio runtime is
        // entered first so the stdlib's asynchronous natives have their pool
        pub fn run() -> () {
            let runtime = tokio::runtime::Builder::new_multi_thread()
                .enable_all()
                .build()
                .expect("cask: the tokio runtime could not start");
            let _entered = runtime.enter();
            if trace() {
                eprintln!("cask: running the message loop");
            }
            unsafe {
                let mut message = MSG::default();
                while GetMessageW(&mut message, None, 0, 0).as_bool() {
                    let _ = TranslateMessage(&message);
                    DispatchMessageW(&message);
                }
            }
        }

        pub fn quit() -> () {
            unsafe { PostQuitMessage(0) }
        }
    }

    // ---- anywhere else: signatures only, so the program typechecks before a Linux or Windows box builds it ----

    #[cfg(not(any(target_os = "linux", windows)))]
    mod imp {
        use super::{Handler, Ready};

        #[derive(Clone)]
        pub struct CaskWindow;

        const ELSEWHERE: &str = "the Rust cask runs on Linux and Windows; on this platform use `term build --target macos`";

        pub fn open_window(_title: String, _width: i64, _height: i64) -> CaskWindow {
            unimplemented!("{}", ELSEWHERE)
        }
        pub fn load_bundle(_handle: CaskWindow, _path: String) -> () {
            unimplemented!("{}", ELSEWHERE)
        }
        pub fn load_url(_handle: CaskWindow, _url: String) -> () {
            unimplemented!("{}", ELSEWHERE)
        }
        pub fn eval(_handle: CaskWindow, _script: String) -> () {
            unimplemented!("{}", ELSEWHERE)
        }
        pub fn emit(_handle: CaskWindow, _name: String, _text: String) -> () {
            unimplemented!("{}", ELSEWHERE)
        }
        pub fn on_message(_handle: CaskWindow, _handler: Handler) -> () {
            unimplemented!("{}", ELSEWHERE)
        }
        pub fn on_ready(_handle: CaskWindow, _handler: Ready) -> () {
            unimplemented!("{}", ELSEWHERE)
        }
        pub fn on_close(_handle: CaskWindow, _handler: Ready) -> () {
            unimplemented!("{}", ELSEWHERE)
        }
        pub fn close(_handle: CaskWindow) -> () {
            unimplemented!("{}", ELSEWHERE)
        }
        pub fn snapshot(_handle: CaskWindow, _path: String, _done: Ready) -> () {
            unimplemented!("{}", ELSEWHERE)
        }
        pub fn show(_handle: CaskWindow) -> () {
            unimplemented!("{}", ELSEWHERE)
        }
        pub fn activate(_handle: CaskWindow) -> () {
            unimplemented!("{}", ELSEWHERE)
        }
        pub fn run() -> () {
            unimplemented!("{}", ELSEWHERE)
        }
        pub fn quit() -> () {
            unimplemented!("{}", ELSEWHERE)
        }
    }

    pub use imp::*;
}
