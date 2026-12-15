// The cask runtime on Android: one Activity holding one WebView, a JavaScript interface that receives what the page
// posts through `window.term.post(text)`, and `evaluateJavascript` to answer it. Reached only through the public
// cask API in ../cask.tree, whose tasks map to the functions of `object cask` below.
//
// ANDROID OWNS THE PROCESS. There is no `main`: the system creates the Activity, so `run` has nothing to do, and
// `openWindow` can only record what was asked until an Activity exists. The build emits a `TermActivity` that
// extends `CaskActivity` and calls the program's `boot` from `program()`; `onCreate` runs it, then builds the WebView
// from the handle `openWindow` left behind and applies the load that was asked for. That is the same shape the iOS
// runtime uses for UIApplicationMain.
//
// THE PAGE ADOPTS THE BRIDGE. `addJavascriptInterface` exposes `__term_native.post` to the page before any of its
// scripts run; the page-side runtime (deck/seed/code/native/webview/runtime/bridge.ts) builds `window.term` over it
// when the cask did not inject one. Injecting at document start would need androidx.webkit, and this file has no
// dependency beyond the platform.
//
// Every call into the WebView happens on the main thread, so replies and pushes hop there through a Handler. A
// reply handler is `suspend`, started with the standard library's `startCoroutine` and no kotlinx dependency, the
// way the rest of the Kotlin natives run their suspend functions.
import android.app.Activity
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Canvas
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import java.io.File
import java.io.FileOutputStream
import kotlin.coroutines.Continuation
import kotlin.coroutines.CoroutineContext
import kotlin.coroutines.EmptyCoroutineContext
import kotlin.coroutines.startCoroutine
import org.json.JSONObject

// the log tag every line the cask prints goes under, so `adb logcat -s cask` reads it
private const val TAG = "cask"

// where the app's page lives inside the APK, and the asset directory whose files `bundlePath` answers with
private const val PAGE_ASSET = "webview"

private val main = Handler(Looper.getMainLooper())

// installed when a document starts: an uncaught error or an unhandled rejection in the page becomes a `cask_log`
// line, even one thrown before the bridge module is evaluated
private const val ERROR_LISTENERS = """
window.addEventListener('error', function (event) {
  __term_native.post(JSON.stringify({ id: '', command: 'cask_log', arguments: { text: 'error: ' + (event.message || String(event.error)) + ' at ' + (event.filename || '?') + ':' + (event.lineno || 0) } }))
});
window.addEventListener('unhandledrejection', function (event) {
  var reason = event.reason;
  __term_native.post(JSON.stringify({ id: '', command: 'cask_log', arguments: { text: 'unhandled rejection: ' + (reason && reason.message ? reason.message + '\n' + reason.stack : String(reason)) } }))
});
"""

private fun extractRequestId(text: String): String =
    try {
        JSONObject(text).optString("id", "")
    } catch (_: kotlin.Exception) {
        ""
    }

private fun encodeErrorReply(id: String, message: String): String =
    JSONObject()
        .put("id", id)
        .put("exception", message)
        .toString()

private fun originOf(url: String): String? {
    val parsed = try {
        Uri.parse(url)
    } catch (_: kotlin.Exception) {
        return null
    }
    val scheme = parsed.scheme?.lowercase() ?: return null
    val host = parsed.host?.lowercase() ?: return null
    if (scheme.isEmpty() || host.isEmpty()) return null
    val port = parsed.port
    return if (port >= 0) "$scheme://$host:$port" else "$scheme://$host"
}

// receives every `window.term.post`. Exposed to the page as `__term_native`. Dispatches onto the main thread so
// Term handlers and handle tables never race with the JavaBridge background thread
class CaskInterface(private val handle: CaskWindow) {
    @JavascriptInterface
    fun post(text: String) {
        val trace = System.getenv("CASK_TRACE") != null
        val requestId = extractRequestId(text)
        main.post {
            val handler = handle.onMessage ?: return@post
            val generation = handle.pageGeneration
            if (trace) Log.i(TAG, "cask <- $text")
            val continuation = object : Continuation<String> {
                override val context: CoroutineContext = EmptyCoroutineContext
                override fun resumeWith(result: Result<String>) {
                    val reply = result.getOrElse {
                        encodeErrorReply(requestId, it.message ?: it.toString())
                    }
                    if (trace) Log.i(TAG, "cask -> $reply")
                    val script = "window.term.reply(JSON.parse(${cask.quote(reply)}))"
                    main.post {
                        if (handle.pageGeneration != generation) return@post
                        handle.webview?.evaluateJavascript(script, null)
                    }
                }
            }
            handler.startCoroutine(text, continuation)
        }
    }
}

// what a page load is, kept until the Activity exists
internal sealed class PendingLoad {
    class Asset(val directory: String) : PendingLoad()
    class FileBundle(val directory: String) : PendingLoad()
    class Url(val url: String) : PendingLoad()
}

// one window and the WebView inside it. The opaque handle Term holds. The WebView is created against applicationContext
// so it survives Activity configuration changes without being destroyed
class CaskWindow(val title: String, val width: Long, val height: Long) {
    var webview: WebView? = null
    var activity: Activity? = null
    var onMessage: (suspend (String) -> String)? = null
    var onReady: (() -> Unit)? = null
    // what runs when this window closes: the Activity finishing (native-dom-0030)
    val onClose = mutableListOf<() -> Unit>()
    internal var pending: PendingLoad? = null
    internal var pageGeneration: Long = 0L
    internal var allowedAssetPrefix: String? = null
    internal var allowedFilePrefix: String? = null
    internal var allowedOrigin: String? = null

    internal fun closed() {
        val handlers = onClose.toList()
        onClose.clear()
        handlers.forEach { it() }
        webview?.let { view ->
            (view.parent as? ViewGroup)?.removeView(view)
            view.destroy()
        }
        webview = null
    }

    internal fun isNavigationAllowed(url: String?): Boolean {
        if (url.isNullOrEmpty()) return false
        if (url == "about:blank") return true
        if (url.contains('\u0000') || url.contains('\r') || url.contains('\n')) return false
        allowedAssetPrefix?.let { prefix ->
            if (url.startsWith(prefix) && !url.contains("..") && !url.contains('\\')) return true
        }
        allowedFilePrefix?.let { prefix ->
            if (url.startsWith("file://")) {
                val parsed = Uri.parse(url).path
                if (parsed != null) {
                    val canonical = try {
                        File(parsed).canonicalPath
                    } catch (_: kotlin.Exception) {
                        ""
                    }
                    if (canonical.startsWith(prefix) && !url.contains("..")) return true
                }
            }
        }
        allowedOrigin?.let { origin ->
            if (originOf(url) == origin) return true
        }
        return false
    }

    // build (or re-attach after a configuration change) the WebView inside the Activity
    internal fun attach(activity: Activity) {
        this.activity = activity
        val existing = webview
        if (existing != null) {
            (existing.parent as? ViewGroup)?.removeView(existing)
            activity.setContentView(existing)
            activity.title = title
            applyPendingLoad()
            return
        }
        val view = WebView(activity.applicationContext)
        view.settings.javaScriptEnabled = true
        view.settings.allowFileAccess = true
        view.settings.allowFileAccessFromFileURLs = false
        view.settings.allowUniversalAccessFromFileURLs = false
        view.addJavascriptInterface(CaskInterface(this), "__term_native")
        view.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val target = request?.url?.toString()
                if (!isNavigationAllowed(target)) {
                    if (System.getenv("CASK_TRACE") != null) Log.w(TAG, "cask blocked navigation: $target")
                    return true
                }
                return false
            }

            @Suppress("OVERRIDE_DEPRECATION")
            override fun shouldOverrideUrlLoading(view: WebView?, url: String?): Boolean {
                if (!isNavigationAllowed(url)) {
                    if (System.getenv("CASK_TRACE") != null) Log.w(TAG, "cask blocked navigation: $url")
                    return true
                }
                return false
            }

            // the page's errors reach the cask's log from the moment the document starts, before any module of the
            // page is evaluated, the way the Swift and Rust runtimes inject the same two listeners at document start.
            // `__term_native` is the interface below, which the page-side runtime builds `window.term` over
            override fun onPageStarted(view: WebView?, url: String?, favicon: android.graphics.Bitmap?) {
                pageGeneration += 1L
                view?.evaluateJavascript(ERROR_LISTENERS, null)
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                onReady?.invoke()
            }
        }
        webview = view
        activity.setContentView(view)
        activity.title = title
        applyPendingLoad()
    }

    internal fun applyPendingLoad() {
        val view = webview ?: return
        val load = pending ?: return
        pending = null
        pageGeneration += 1L
        when (load) {
            is PendingLoad.Asset -> {
                val clean = load.directory.trim('/')
                allowedAssetPrefix = "file:///android_asset/$clean/"
                allowedFilePrefix = null
                allowedOrigin = null
                view.loadUrl("file:///android_asset/$clean/index.html")
            }
            is PendingLoad.FileBundle -> {
                val canonical = try {
                    File(load.directory).canonicalPath.trimEnd('/') + "/"
                } catch (_: kotlin.Exception) {
                    load.directory.trimEnd('/') + "/"
                }
                allowedAssetPrefix = null
                allowedFilePrefix = canonical
                allowedOrigin = null
                view.loadUrl("file://${canonical}index.html")
            }
            is PendingLoad.Url -> {
                allowedAssetPrefix = null
                allowedFilePrefix = null
                allowedOrigin = originOf(load.url)
                view.loadUrl(load.url)
            }
        }
    }
}

// the Activity the build emits `TermActivity` from. `program` is the program's `boot`, called once when no window
// exists yet so configuration changes re-attach the live WebView instead of destroying page state
abstract class CaskActivity : Activity() {
    abstract fun program()

    // android.os.Bundle by its whole name: an import would take `Bundle` from the program's own `bundle` exception form
    override fun onCreate(saved: android.os.Bundle?) {
        super.onCreate(saved)
        cask.activity = this
        if (cask.pending == null) {
            program()
        }
        cask.pending?.attach(this)
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
    }

    // an Android app's one window is its Activity, so only Activity finishing closes the window; on rotation detach
    // the WebView cleanly so it survives re-attachment
    override fun onDestroy() {
        if (isFinishing) {
            cask.pending?.closed()
            cask.pending = null
        } else {
            cask.pending?.webview?.let { view ->
                (view.parent as? ViewGroup)?.removeView(view)
            }
        }
        if (cask.activity === this) {
            cask.activity = null
        }
        super.onDestroy()
    }

    // the platform's answer to a permission request goes to the Activity, and the permission runtime waits on it
    @Suppress("OVERRIDE_DEPRECATION")
    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        for (body in hostPermissionAnswers.toList()) body(requestCode)
    }
}

// What the device runtimes (site/code/view/native/toolkit/runtime/*.kt) ask of the app they run in, `hostActivity()`
// and `hostPermissionAnswers`, are the APP HOST's, and this file is not always the host: a program drawn in Android's
// own views or in Compose links it for `data-path` alone (the blog, test/compile/blog-native.ts), and its host defines
// the two names already. So they are written beside the `TermActivity` that makes this the host, by
// call/code/cask.ts `caskAndroidDriver` (device-layer-0013). Defined here, they were a conflicting overload in every
// such program

object cask {
    internal var pending: CaskWindow? = null
    internal var activity: Activity? = null

    // Term's `number` is `Long` on this backend
    fun openWindow(title: String, width: Long, height: Long): CaskWindow {
        val handle = CaskWindow(title, width, height)
        pending = handle
        return handle
    }

    // `path` is the asset directory holding index.html when it is relative, or a directory on disk when absolute
    fun loadBundle(handle: CaskWindow, path: String) {
        handle.pending = if (path.startsWith("/")) PendingLoad.FileBundle(path) else PendingLoad.Asset(path)
        main.post { handle.applyPendingLoad() }
    }

    fun loadUrl(handle: CaskWindow, url: String) {
        handle.pending = PendingLoad.Url(url)
        main.post { handle.applyPendingLoad() }
    }

    fun eval(handle: CaskWindow, script: String) {
        main.post { handle.webview?.evaluateJavascript(script, null) }
    }

    fun onMessage(handle: CaskWindow, handler: suspend (String) -> String) {
        handle.onMessage = handler
    }

    // a JavaScript string literal for `text`, so an event or a reply can carry any text into the page
    internal fun quote(text: String): String {
        val out = StringBuilder("\"")
        for (ch in text) {
            when (ch) {
                '\\' -> out.append("\\\\")
                '"' -> out.append("\\\"")
                '\n' -> out.append("\\n")
                '\r' -> out.append("\\r")
                '\t' -> out.append("\\t")
                '\u2028' -> out.append("\\u2028")
                '\u2029' -> out.append("\\u2029")
                else -> if (ch < ' ') out.append(String.format("\\u%04x", ch.code)) else out.append(ch)
            }
        }
        return out.append("\"").toString()
    }

    // push an event into the page: `listen` on the page side receives it by name
    fun emit(handle: CaskWindow, name: String, text: String) {
        val script = "window.term.push(${quote(name)}, ${quote(text)})"
        main.post { handle.webview?.evaluateJavascript(script, null) }
    }

    fun onReady(handle: CaskWindow, handler: () -> Unit) {
        handle.onReady = handler
    }

    // runs when the window closes; on Android, when its Activity finishes (native-dom-0030)
    fun onClose(handle: CaskWindow, handler: () -> Unit) {
        handle.onClose.add(handler)
    }

    // close the window: its Activity finishes, and every `on-close` handler runs
    fun close(handle: CaskWindow) {
        main.post { handle.activity?.finish() }
    }

    // draws the WebView into a bitmap and writes it as a PNG, then calls `done`
    fun snapshot(handle: CaskWindow, path: String, done: () -> Unit) {
        main.post {
            val view = handle.webview
            if (view != null && view.width > 0 && view.height > 0) {
                val bitmap = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888)
                view.draw(Canvas(bitmap))
                FileOutputStream(File(path)).use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
            }
            done()
        }
    }

    // the one window of an Android app is always on screen once the Activity runs
    fun show(handle: CaskWindow) {}

    fun activate(handle: CaskWindow) {}

    // the system runs the process; there is nothing to hand it
    fun run() {}

    fun quit() {
        main.post { activity?.finishAffinity() }
    }

    // leave with a status. Android has no caller reading it, so it is logged first for `adb logcat -s cask`
    fun exit(status: Long) {
        Log.i(TAG, "cask exit $status")
        System.exit(status.toInt())
    }

    private fun copyAssetTree(assets: android.content.res.AssetManager, assetPath: String, destination: File) {
        val children = assets.list(assetPath) ?: kotlin.emptyArray()
        if (children.isEmpty()) {
            try {
                destination.parentFile?.mkdirs()
                assets.open(assetPath).use { input ->
                    FileOutputStream(destination).use { output -> input.copyTo(output) }
                }
            } catch (_: kotlin.Exception) {
                // empty directory or system asset; ignore
            }
            return
        }
        destination.mkdirs()
        for (child in children) {
            val childAsset = if (assetPath.isEmpty()) child else "$assetPath/$child"
            copyAssetTree(assets, childAsset, File(destination, child))
        }
    }

    // the app's own files: the assets beside the page, copied recursively into the app's files directory and refreshed
    // whenever the APK version changes. `webview/` itself stays an asset and is loaded by URL
    fun bundlePath(): String {
        val activity = activity ?: return ""
        val target = File(activity.filesDir, "bundle")
        val stamp = File(target, ".apk-version")
        val apkVersion = try {
            @Suppress("DEPRECATION")
            val info = activity.packageManager.getPackageInfo(activity.packageName, 0)
            "${info.lastUpdateTime}:${info.versionName ?: ""}"
        } catch (_: kotlin.Exception) {
            ""
        }
        val currentStamp = if (stamp.exists()) stamp.readText().trim() else ""
        if (!target.exists() || (apkVersion.isNotEmpty() && currentStamp != apkVersion)) {
            target.deleteRecursively()
            target.mkdirs()
            for (name in activity.assets.list("") ?: kotlin.emptyArray()) {
                if (name == PAGE_ASSET || name == "images" || name == "webkit") continue
                copyAssetTree(activity.assets, name, File(target, name))
            }
            if (apkVersion.isNotEmpty()) {
                stamp.writeText(apkVersion)
            }
        }
        return target.path
    }

    // where the app may write: its own files directory, under `name`. The directory is the APPLICATION's, so an app with
    // no cask window (its views on the toolkit host, native-dom-0014) reads it off the running application instead
    fun dataPath(name: String): String {
        val files = activity?.filesDir ?: runningApplication()?.filesDir ?: return ""
        val directory = File(files, name)
        directory.mkdirs()
        return directory.path
    }

    // the home directory a scope's `$home` names (app-scope). An Android app has no person's home it may reach, only
    // its own data directory, the parent of its files directory, so that is its home
    fun homePath(): String {
        val files = activity?.filesDir ?: runningApplication()?.filesDir ?: return ""
        return files.parentFile?.path ?: files.path
    }

    // the process's Application, which Android names only through ActivityThread: public since API 1, reached by
    // reflection because the SDK hides it
    private fun runningApplication(): android.content.Context? =
        try {
            Class.forName("android.app.ActivityThread").getMethod("currentApplication").invoke(null) as? android.content.Context
        } catch (_: kotlin.Exception) {
            null
        }
}
