// The cask runtime on Apple: one window holding one WKWebView, a script message handler that receives what the page
// posts through `window.term.post(text)`, and `eval` to answer it. Reached only through the public cask API in
// ../cask.tree, whose tasks map to `cask.openWindow`, `cask.loadBundle`, `cask.loadUrl`, `cask.eval`,
// `cask.onMessage`, `cask.onReady`, `cask.snapshot`, `cask.show`, `cask.activate`, `cask.run`, `cask.quit`,
// `cask.exit`, `cask.bundlePath`, `cask.dataPath`, `cask.homePath`.
//
// ONE FILE, TWO TOOLKITS. macOS hosts the WebView in an AppKit window and iOS in a UIKit window, and everything
// between the page and the toolkit is the same: the bridge, the navigation delegate, the snapshot. The toolkit halves
// sit under `#if canImport(AppKit)` and `#if canImport(UIKit)`, so the same emitted program builds for either target
// and the Term module above never learns which.
//
// Two rules the WebView imposes and this file honors. Every call into WKWebView happens on the main thread, so
// `eval` and `snapshot` hop there. The bridge shim is injected at document start so the page finds `window.term`
// before its own script runs, which is what wry does for `window.ipc`
// (land/code/github.com/tauri-apps/wry/src/wkwebview/mod.rs:642).
//
// On iOS a window cannot exist before UIApplicationMain runs, so `openWindow` records what was asked and `run`
// builds it inside the app delegate. A load asked for before `run` is kept on the handle and applied then. On macOS
// the window is made at once and a load runs at once.
import Foundation
import WebKit

#if canImport(AppKit)
import AppKit
#endif
#if canImport(UIKit)
import UIKit
#endif

// what the page sees. `window.term.post` is the one way in; the reply and every pushed event come back through
// `eval` as `window.term.reply(JSON.parse(...))`. `window.term` is frozen and non-configurable, and `onReply`/`onPush`
// are write-once so page scripts cannot hijack the bridge
private let BRIDGE_SHIM = """
(function () {
  var replyHandler = null;
  var pushHandler = null;
  var term = {
    post: function (text) { window.webkit.messageHandlers.term.postMessage(String(text)) },
    reply: function (message) { if (replyHandler) { replyHandler(message) } },
    push: function (name, text) { if (pushHandler) { pushHandler(name, text) } },
    get onReply() { return replyHandler },
    set onReply(fn) { if (replyHandler === null && typeof fn === 'function') { replyHandler = fn } },
    get onPush() { return pushHandler },
    set onPush(fn) { if (pushHandler === null && typeof fn === 'function') { pushHandler = fn } }
  };
  Object.freeze(term.post);
  Object.freeze(term.reply);
  Object.freeze(term.push);
  Object.freeze(term);
  Object.defineProperty(window, 'term', { value: term, writable: false, configurable: false, enumerable: true });
  // a page error before the bridge module is even evaluated (a throw at module init) would otherwise vanish: these
  // two listeners exist from document start and hand every uncaught error to the cask's log
  window.addEventListener('error', function (event) {
    term.post(JSON.stringify({ id: '', command: 'cask_log', arguments: { text: 'error: ' + (event.message || String(event.error)) + ' at ' + (event.filename || '?') + ':' + (event.lineno || 0) } }))
  });
  window.addEventListener('unhandledrejection', function (event) {
    var reason = event.reason;
    term.post(JSON.stringify({ id: '', command: 'cask_log', arguments: { text: 'unhandled rejection: ' + (reason && reason.message ? reason.message + '\\n' + reason.stack : String(reason)) } }))
  });
})();
"""

// the name the page posts to and the handler is registered under
private let BRIDGE_NAME = "term"

// CASK_TRACE=1: every message, reply, window, load and ready printed where the cask prints
private let CASK_TRACE = ProcessInfo.processInfo.environment["CASK_TRACE"] != nil

// Safely quote arbitrary text as a JavaScript string literal (escaping line/paragraph separators too)
private func quoteJSString(_ text: String) -> String {
    if let data = try? JSONSerialization.data(withJSONObject: [text], options: []),
       let wrapped = String(data: data, encoding: .utf8),
       wrapped.count >= 2 {
        let inner = String(wrapped.dropFirst().dropLast())
        return inner
            .replacingOccurrences(of: "\u{2028}", with: "\\u2028")
            .replacingOccurrences(of: "\u{2029}", with: "\\u2029")
    }
    return "\"\""
}

private func originOf(_ url: URL) -> String? {
    guard let scheme = url.scheme?.lowercased(), let host = url.host?.lowercased(), !scheme.isEmpty, !host.isEmpty else {
        return nil
    }
    if let port = url.port {
        return "\(scheme)://\(host):\(port)"
    }
    return "\(scheme)://\(host)"
}

private func extractRequestId(_ text: String) -> String {
    guard let data = text.data(using: .utf8),
          let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
          let id = object["id"] as? String else {
        return ""
    }
    return id
}

private func encodeErrorReply(id: String, message: String) -> String {
    let payload: [String: Any] = ["id": id, "exception": message]
    if let data = try? JSONSerialization.data(withJSONObject: payload, options: []),
       let json = String(data: data, encoding: .utf8) {
        return json
    }
    return "{\"id\":\"\",\"exception\":\"bridge error\"}"
}

// receives every `window.term.post`. One per window, holding the handler the Term program registered. The handler
// is asynchronous and answers with the reply text; the reply goes back into the page on the main thread, which is
// the one thread WKWebView accepts a script from. CASK_TRACE=1 in the environment prints every message and reply
final class CaskBridge: NSObject, WKScriptMessageHandler {
    // an async Term task is `async throws` on Swift, so the handler is taken as one. The generated dispatch answers
    // every raise itself; one that still escapes is answered as an exception preserving the caller's request id
    var onMessage: ((String) async throws -> String)?
    weak var webview: WKWebView?
    weak var owner: CaskWindow?
    private let trace = ProcessInfo.processInfo.environment["CASK_TRACE"] != nil

    func userContentController(
        _ controller: WKUserContentController,
        didReceive message: WKScriptMessage
    ) {
        guard let text = message.body as? String, let handler = onMessage else { return }
        let requestId = extractRequestId(text)
        let generation = owner?.pageGeneration ?? 0
        if trace { print("cask <- \(text)") }
        Task {
            let reply: String
            do {
                reply = try await handler(text)
            } catch {
                reply = encodeErrorReply(id: requestId, message: "\(error)")
            }
            if self.trace { print("cask -> \(reply)") }
            let script = "window.term.reply(JSON.parse(\(quoteJSString(reply))))"
            await MainActor.run {
                if let owner = self.owner, owner.pageGeneration != generation {
                    return
                }
                self.webview?.evaluateJavaScript(script, completionHandler: nil)
            }
        }
    }
}

// tells the Term program when the page has finished loading and enforces navigation origin restrictions
final class CaskNavigation: NSObject, WKNavigationDelegate {
    var onReady: (() -> Void)?
    weak var owner: CaskWindow?

    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationAction: WKNavigationAction,
        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
        guard let url = navigationAction.request.url else {
            decisionHandler(.cancel)
            return
        }
        if url.absoluteString == "about:blank" {
            decisionHandler(.allow)
            return
        }
        if let bundleRoot = owner?.allowedBundleRoot, url.isFileURL {
            let resolved = url.standardizedFileURL.resolvingSymlinksInPath().path
            if resolved.hasPrefix(bundleRoot) && !url.absoluteString.contains("..") {
                decisionHandler(.allow)
                return
            }
            if CASK_TRACE { print("cask blocked file navigation: \(url.absoluteString)") }
            decisionHandler(.cancel)
            return
        }
        if let allowedOrigin = owner?.allowedOrigin, originOf(url) == allowedOrigin {
            decisionHandler(.allow)
            return
        }
        if CASK_TRACE { print("cask blocked navigation: \(url.absoluteString)") }
        decisionHandler(.cancel)
    }

    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        owner?.pageGeneration &+= 1
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        if CASK_TRACE { print("cask ready: \(webView.url?.path ?? "?")") }
        onReady?()
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        if CASK_TRACE { print("cask load failed: \(error.localizedDescription)") }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if CASK_TRACE { print("cask load failed: \(error.localizedDescription)") }
    }
}

// what a page load is, kept until the window exists on the toolkit that builds it late
private enum PendingLoad {
    case bundle(String)
    case url(String)
}

// one window and the WebView inside it. The opaque handle Term holds. The WebView is made at `openWindow` on every
// toolkit, because a WKWebView may exist before it is in a window; the window itself is made when the toolkit allows
final class CaskWindow {
    let title: String
    let width: Int
    let height: Int
    let webview: WKWebView
    let bridge = CaskBridge()
    let navigation = CaskNavigation()
    fileprivate var pending: PendingLoad?
    var pageGeneration: UInt64 = 0
    var allowedBundleRoot: String?
    var allowedOrigin: String?
    // what runs when this window closes, by the person or by `close`, in the order registered (native-dom-0030: a
    // cask's dispatcher drops every handle the window's page held)
    var onClose: [() -> Void] = []
    #if canImport(AppKit)
    var window: NSWindow?
    var closeObserver: NSObjectProtocol?
    #endif
    #if canImport(UIKit)
    var window: UIWindow?
    #endif

    init(title: String, width: Int, height: Int) {
        self.title = title
        self.width = width
        self.height = height

        let controller = WKUserContentController()
        controller.add(bridge, name: BRIDGE_NAME)
        controller.addUserScript(
            WKUserScript(source: BRIDGE_SHIM, injectionTime: .atDocumentStart, forMainFrameOnly: true)
        )
        let configuration = WKWebViewConfiguration()
        configuration.userContentController = controller
        // Disable broad file/universal access; loadFileURL(allowingReadAccessTo:) scopes reads strictly to the bundle
        configuration.preferences.setValue(false, forKey: "allowFileAccessFromFileURLs")
        configuration.setValue(false, forKey: "allowUniversalAccessFromFileURLs")

        webview = WKWebView(
            frame: CGRect(x: 0, y: 0, width: CGFloat(width), height: CGFloat(height)),
            configuration: configuration
        )
        webview.navigationDelegate = navigation
        bridge.webview = webview
        bridge.owner = self
        navigation.owner = self
    }

    deinit {
        #if canImport(AppKit)
        if let token = closeObserver {
            NotificationCenter.default.removeObserver(token)
            closeObserver = nil
        }
        #endif
    }

    // run the load that was asked for, once the window can carry it
    fileprivate func applyPendingLoad() {
        guard let load = pending else { return }
        pending = nil
        pageGeneration &+= 1
        if CASK_TRACE { print("cask load: \(load)") }
        switch load {
        case .bundle(let path):
            let directory = URL(fileURLWithPath: path, isDirectory: true).standardizedFileURL.resolvingSymlinksInPath()
            let rootPath = directory.path.hasSuffix("/") ? directory.path : directory.path + "/"
            allowedBundleRoot = rootPath
            allowedOrigin = nil
            webview.loadFileURL(directory.appendingPathComponent("index.html"), allowingReadAccessTo: directory)
        case .url(let text):
            if let url = URL(string: text) {
                allowedBundleRoot = nil
                allowedOrigin = originOf(url)
                webview.load(URLRequest(url: url))
            }
        }
    }
}

#if canImport(AppKit)

// keeps the app alive after the last window closes only as long as the program wants; a one-window cask quits
final class CaskDelegate: NSObject, NSApplicationDelegate {
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        true
    }
}

#endif

#if canImport(UIKit)

// the one window of an iOS cask, built when the app has launched. `openWindow` leaves the handle here for it
final class CaskAppDelegate: NSObject, UIApplicationDelegate {
    static var pending: CaskWindow?
    var window: UIWindow?

    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
    ) -> Bool {
        guard let handle = CaskAppDelegate.pending else { return true }
        let window = UIWindow(frame: UIScreen.main.bounds)
        let controller = UIViewController()
        controller.view.backgroundColor = .systemBackground
        handle.webview.translatesAutoresizingMaskIntoConstraints = false
        controller.view.addSubview(handle.webview)
        let safe = controller.view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            handle.webview.topAnchor.constraint(equalTo: safe.topAnchor),
            handle.webview.bottomAnchor.constraint(equalTo: safe.bottomAnchor),
            handle.webview.leadingAnchor.constraint(equalTo: safe.leadingAnchor),
            handle.webview.trailingAnchor.constraint(equalTo: safe.trailingAnchor),
        ])
        window.rootViewController = controller
        window.makeKeyAndVisible()
        self.window = window
        handle.window = window
        handle.applyPendingLoad()
        return true
    }
}

#endif

enum cask {
    // every window that is open, held here so it lives until it is closed. The program's handle is a local like any
    // other: one opened inside a callback went out of scope when the callback returned, took the window and its WebView
    // with it, and the page's load neither finished nor failed (native-dom-0028, 2026-10-02). A platform keeps an open
    // window alive; so does the cask
    private static var open: [CaskWindow] = []

    #if canImport(AppKit)
    private static let delegate = CaskDelegate()

    // the app object, made once on first use, with the delegate that lets a closed window end the process
    private static func app() -> NSApplication {
        let app = NSApplication.shared
        if app.delegate == nil {
            // a test window (TERM_WINDOW_AWAY) is an accessory: no Dock icon, and it never becomes the active app
            app.setActivationPolicy(windowAway ? .accessory : .regular)
            app.delegate = delegate
        }
        return app
    }

    // TERM_WINDOW_AWAY: the test harnesses set it, so a test app's window opens past the right edge of every screen and
    // never takes focus from whoever is typing. A window there is still loaded, drawn and snapshotted. Unset, nothing
    // changes
    static let windowAway = ProcessInfo.processInfo.environment["TERM_WINDOW_AWAY"] != nil

    // just past the right edge of the rightmost screen, at its bottom
    private static func awayOrigin() -> NSPoint {
        let right = NSScreen.screens.map { $0.frame.maxX }.max() ?? 0
        let bottom = NSScreen.screens.map { $0.frame.minY }.min() ?? 0
        return NSPoint(x: right + 200, y: bottom)
    }
    #endif

    // Term's `number` is `Int` on this backend, so the size arrives as integers
    static func openWindow(_ title: String, _ width: Int, _ height: Int) -> CaskWindow {
        #if canImport(AppKit)
        // the application object before the WebView: WebKit starts its content process against the running app,
        // and a WKWebView made before NSApplication exists never finishes loading
        _ = app()
        #endif
        let handle = CaskWindow(title: title, width: width, height: height)
        #if canImport(AppKit)
        let frame = NSRect(x: 0, y: 0, width: CGFloat(width), height: CGFloat(height))
        let window = NSWindow(
            contentRect: frame,
            styleMask: [.titled, .closable, .miniaturizable, .resizable],
            backing: .buffered,
            defer: false
        )
        window.title = title
        handle.webview.autoresizingMask = [.width, .height]
        window.contentView = handle.webview
        if windowAway {
            window.setFrameOrigin(awayOrigin())
        } else {
            window.center()
        }
        // the handle owns the window; without this AppKit releases it when the last reference goes
        window.isReleasedWhenClosed = false
        // NOT on screen yet. A test that only talks over the bridge never shows anything; `show` puts the window
        // on screen behind everything, `activate` brings it to the front with focus
        handle.window = window
        // released when the person closes it, and not before; store observer token to prevent NotificationCenter leaks
        handle.closeObserver = NotificationCenter.default.addObserver(forName: NSWindow.willCloseNotification, object: window, queue: .main) { [weak handle] _ in
            guard let handle = handle else { return }
            if let token = handle.closeObserver {
                NotificationCenter.default.removeObserver(token)
                handle.closeObserver = nil
            }
            for closed in handle.onClose {
                closed()
            }
            handle.onClose = []
            open.removeAll { $0 === handle }
        }
        #endif
        #if canImport(UIKit)
        // the window is built by the app delegate once UIApplicationMain runs. The last handle opened is the one shown
        CaskAppDelegate.pending = handle
        #endif
        open.append(handle)
        return handle
    }

    // `path` is the directory holding index.html; the page may read its siblings and nothing above them
    static func loadBundle(_ handle: CaskWindow, _ path: String) {
        handle.pending = .bundle(path)
        #if canImport(AppKit)
        DispatchQueue.main.async { handle.applyPendingLoad() }
        #endif
    }

    static func loadUrl(_ handle: CaskWindow, _ url: String) {
        handle.pending = .url(url)
        #if canImport(AppKit)
        DispatchQueue.main.async { handle.applyPendingLoad() }
        #endif
    }

    // always on the main thread, which is the one rule WKWebView enforces
    static func eval(_ handle: CaskWindow, _ script: String) {
        DispatchQueue.main.async {
            handle.webview.evaluateJavaScript(script, completionHandler: nil)
        }
    }

    // push an event into the page: `listen` on the page side receives it by name. The other direction of the
    // bridge, for what a cask has to say unasked: progress, a file changed, a window event
    static func emit(_ handle: CaskWindow, _ name: String, _ text: String) {
        let script = "window.term.push(\(quoteJSString(name)), \(quoteJSString(text)))"
        DispatchQueue.main.async {
            handle.webview.evaluateJavaScript(script, completionHandler: nil)
        }
    }

    static func onMessage(_ handle: CaskWindow, _ handler: @escaping (String) async throws -> String) {
        handle.bridge.onMessage = handler
    }

    // runs when the window closes, whoever closed it. On iOS a cask has one window for the life of the process, so
    // nothing closes it and a handler registered here never runs (native-dom-0030)
    static func onClose(_ handle: CaskWindow, _ handler: @escaping () -> Void) {
        handle.onClose.append(handler)
    }

    // close the window the way the person does, so everything registered with `on-close` runs. On iOS there is no
    // second window to close, and this does nothing
    static func close(_ handle: CaskWindow) {
        #if canImport(AppKit)
        DispatchQueue.main.async { handle.window?.close() }
        #endif
    }

    // fires once per load, after the page has finished. Registered before `load-bundle` so the first load is seen
    static func onReady(_ handle: CaskWindow, _ handler: @escaping () -> Void) {
        handle.navigation.onReady = handler
    }

    // writes a PNG of the page as drawn to `path`, then calls `done`. The proof of a build on every platform, and
    // independent of which display the window landed on
    static func snapshot(_ handle: CaskWindow, _ path: String, _ done: @escaping () -> Void) {
        DispatchQueue.main.async {
            handle.webview.takeSnapshot(with: nil) { image, _ in
                #if canImport(AppKit)
                if let image = image,
                   let tiff = image.tiffRepresentation,
                   let bitmap = NSBitmapImageRep(data: tiff),
                   let png = bitmap.representation(using: .png, properties: [:]) {
                    try? png.write(to: URL(fileURLWithPath: path))
                }
                #endif
                #if canImport(UIKit)
                if let png = image?.pngData() {
                    try? png.write(to: URL(fileURLWithPath: path))
                }
                #endif
                done()
            }
        }
    }

    // put the window on screen, behind every other window and without focus. Enough for a snapshot. On iOS the
    // one window is on screen once the app runs, so this has nothing to add
    static func show(_ handle: CaskWindow) {
        #if canImport(AppKit)
        DispatchQueue.main.async {
            handle.window?.orderBack(nil)
        }
        #endif
    }

    // bring the app and its window to the front and give it focus
    static func activate(_ handle: CaskWindow) {
        #if canImport(AppKit)
        DispatchQueue.main.async {
            // a test window never takes the keyboard or activates the app (windowAway)
            if windowAway {
                handle.window?.orderFrontRegardless()
            } else {
                handle.window?.makeKeyAndOrderFront(nil)
                NSApplication.shared.activate(ignoringOtherApps: true)
            }
        }
        #endif
    }

    // hands the process to the toolkit. Returns only when the app quits. Standard output is made unbuffered first,
    // so a line a program prints reaches a pipe before the process is killed rather than dying in the buffer with it
    static func run() {
        setvbuf(stdout, nil, _IONBF, 0)
        #if canImport(AppKit)
        app().run()
        #endif
        #if canImport(UIKit)
        _ = UIApplicationMain(
            CommandLine.argc,
            CommandLine.unsafeArgv,
            nil,
            NSStringFromClass(CaskAppDelegate.self)
        )
        #endif
    }

    static func quit() {
        DispatchQueue.main.async {
            #if canImport(AppKit)
            NSApplication.shared.terminate(nil)
            #endif
            #if canImport(UIKit)
            Foundation.exit(0)
            #endif
        }
    }

    // leave with a status the caller of the process can read, said out loud first for a simulator's console, where
    // no caller reads a status. The smoke test's verdict
    static func exit(_ status: Int) {
        print("cask exit \(status)")
        Foundation.exit(Int32(status))
    }

    // the app's own files: the Resources directory of a macOS bundle, the bundle itself on iOS, or the executable's
    // directory when run bare
    static func bundlePath() -> String {
        if let resources = Bundle.main.resourcePath, FileManager.default.fileExists(atPath: resources) {
            return resources
        }
        return Bundle.main.bundleURL.deletingLastPathComponent().path
    }

    // where the app may write: Application Support on macOS, the app's Documents on iOS, made on first ask
    static func dataPath(_ name: String) -> String {
        #if canImport(AppKit)
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        let directory = base.appendingPathComponent(name, isDirectory: true)
        #else
        let directory = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        #endif
        try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        return directory.path
    }

    // the person's home directory, which a scope's `$home` names (app-scope): theirs on macOS, the app's sandbox
    // home on iOS, which is the only home an iOS app has
    static func homePath() -> String {
        NSHomeDirectory()
    }
}
