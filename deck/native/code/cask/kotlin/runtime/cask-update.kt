// Over-the-air page updates on Android (native-dom-0023): the client half, the twin of the Apple one
// (../../swift/runtime/cask-update.swift), which documents the order a launch runs in. The publisher is
// deck/command/code/work/self/page-update.tree. Reached through ../cask.tree as `caskUpdate.launchPath`,
// `caskUpdate.check`, `caskUpdate.ready`.
//
// Two things differ from Apple, both because Android ships the app as an APK:
//
//   - the runtime version and the public key are read from the APK's own assets, never from a copy of them. The
//     cask's `bundle-path` copies assets into the files directory once, and a copy made by an older install would
//     answer an older runtime version after the app itself was updated
//   - the shipped page is the asset directory `page`, so the path for it is that name, which `load-bundle` loads as an
//     asset. A downloaded update is a directory on disk, an absolute path, which `load-bundle` loads as a file
//
// Nothing here trusts the network: a manifest is used only after its exact bytes verify (Ed25519) against the key
// inside the APK (`update-key.ed25519`, the 32 raw bytes of the public key), and an asset only after its sha256 equals
// the one the signed manifest names. The verify is @term/base's own: `eddsa.verify`, the runtime its
// cryptography/signature `verify` forwards to on Kotlin, which ../cask.tree docks so it is in every cask program. It is
// called here, on the worker thread, because a Term task cannot run off the main thread.
import android.os.Handler
import android.os.Looper
import android.util.Log
import java.io.ByteArrayOutputStream
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.Base64
import org.json.JSONArray
import org.json.JSONObject

private val updateMain = Handler(Looper.getMainLooper())

object caskUpdate {
    private const val MAX_MANIFEST_BYTES = 1024 * 1024
    private const val MAX_ASSET_BYTES = 32 * 1024 * 1024
    private const val CONNECT_TIMEOUT_MS = 15_000
    private const val READ_TIMEOUT_MS = 30_000

    private fun allowFileUpdates(): Boolean = System.getenv("CASK_ALLOW_FILE_UPDATES") == "1"

    private fun isValidId(id: String): Boolean {
        if (id.isEmpty() || id.length > 128 || id == "." || id == ".." || id.startsWith(".")) return false
        for (ch in id) {
            val ok = (ch in 'a'..'z') || (ch in 'A'..'Z') || (ch in '0'..'9') || ch == '.' || ch == '_' || ch == '-'
            if (!ok) return false
        }
        return true
    }

    private fun isSafeRelativePath(path: String): Boolean {
        if (path.isEmpty() || path.startsWith("/") || path.contains("\\") || path.contains('\u0000') || path.contains(":")) {
            return false
        }
        for (segment in path.split("/")) {
            if (segment.isEmpty() || segment == "." || segment == "..") return false
        }
        return true
    }

    private fun isAllowedUpdateUrl(url: String): Boolean {
        if (url.contains('\u0000') || url.contains('\r') || url.contains('\n')) return false
        if (url.startsWith("https://")) return true
        if (url.startsWith("file://") && allowFileUpdates()) return true
        return false
    }

    private fun readBuildNumber(file: File): Long? = read(file)?.toLongOrNull()

    private fun asset(name: String): ByteArray? =
        try {
            cask.activity?.assets?.open(name)?.use { it.readBytes() }
        } catch (_: kotlin.Exception) {
            null
        }

    private fun embeddedVersion(): String = asset("runtime-version")?.toString(Charsets.UTF_8)?.trim() ?: ""

    private fun updates(data: String): File = File(data, "updates")

    private fun read(file: File): String? = if (file.exists()) file.readText().trim() else null

    private fun bad(data: String): Set<String> = (read(File(updates(data), "bad")) ?: "").split("\n").filter { it.isNotEmpty() }.toSet()

    private fun markBad(data: String, id: String) {
        val file = File(updates(data), "bad")
        file.writeText((bad(data) + id).joinToString("\n"))
    }

    // the page to load: `page`, the shipped asset directory, or the newest downloaded update that matches this binary
    // and has not failed a launch. `resources` is the Apple runtime's; Android reads its own APK. Records which update
    // this launch runs, so a crash before `ready` is known about at the next launch
    fun launchPath(resources: String, page: String, data: String): String {
        val root = updates(data)
        root.mkdirs()
        val launching = File(root, "launching")

        read(launching)?.takeIf { it.isNotEmpty() }?.let { failed ->
            markBad(data, failed)
            if (read(File(root, "current")) == failed) File(root, "current").delete()
            launching.delete()
        }

        val id = read(File(root, "current"))?.takeIf { isValidId(it) && it !in bad(data) } ?: return page
        val dir = File(root, id)
        if (read(File(dir, ".runtime-version")) != embeddedVersion() || !File(dir, "index.html").exists()) return page
        launching.writeText(id)
        return dir.path
    }

    // the first render happened: whatever this launch ran is good
    fun ready(data: String) {
        File(updates(data), "launching").delete()
    }

    // `sig=":<base64>:", keyid="root", alg="ed25519"`, the form the publisher writes. A line naming any other
    // algorithm is no signature
    private fun signature(header: String): ByteArray? {
        if (!header.contains("alg=\"ed25519\"")) return null
        val start = header.indexOf("sig=\":")
        if (start < 0) return null
        val end = header.indexOf(":\"", start + 6)
        if (end < 0) return null
        return try {
            Base64.getDecoder().decode(header.substring(start + 6, end))
        } catch (_: kotlin.Exception) {
            null
        }
    }

    private fun verified(manifest: ByteArray, header: String): Boolean {
        val key = asset("update-key.ed25519") ?: return false
        val sig = signature(header) ?: return false
        // eddsa.verify throws on a key or signature of the wrong length, which is no signature either
        return try {
            eddsa.verify(key, manifest, sig)
        } catch (_: kotlin.Exception) {
            false
        }
    }

    // base64url sha256, the manifest's encoding
    private fun hash(bytes: ByteArray): String =
        Base64.getUrlEncoder().withoutPadding().encodeToString(MessageDigest.getInstance("SHA-256").digest(bytes))

    private fun readBounded(stream: java.io.InputStream, maxBytes: Int): ByteArray? {
        val out = ByteArrayOutputStream()
        val buf = ByteArray(16384)
        var total = 0
        while (true) {
            val n = stream.read(buf)
            if (n < 0) break
            total += n
            if (total > maxBytes) return null
            out.write(buf, 0, n)
        }
        return out.toByteArray()
    }

    private fun fetch(url: String, maxBytes: Int): ByteArray? {
        if (!isAllowedUpdateUrl(url)) return null
        return try {
            val parsed = URL(url)
            if (parsed.protocol.equals("file", ignoreCase = true)) {
                val file = File(parsed.path)
                if (!file.isFile || file.length() > maxBytes.toLong()) return null
                file.inputStream().use { readBounded(it, maxBytes) }
            } else {
                val conn = parsed.openConnection() as? HttpURLConnection ?: return null
                conn.connectTimeout = CONNECT_TIMEOUT_MS
                conn.readTimeout = READ_TIMEOUT_MS
                conn.instanceFollowRedirects = false
                conn.requestMethod = "GET"
                try {
                    val code = conn.responseCode
                    if (code < 200 || code >= 300) return null
                    val contentLength = conn.contentLengthLong
                    if (contentLength > maxBytes.toLong()) return null
                    conn.inputStream.use { readBounded(it, maxBytes) }
                } finally {
                    conn.disconnect()
                }
            }
        } catch (_: kotlin.Exception) {
            null
        }
    }

    // fetch, check and stage the newest update off the main thread, then call `done` ON THE MAIN THREAD with `none`,
    // `current`, `applied <id>` or `refused: <reason>`. Never touches the page that is running
    fun check(resources: String, data: String, base: String, channel: String, done: (String) -> Unit) {
        Thread {
            val status = apply(data, base, channel)
            if (System.getenv("CASK_TRACE") != null) Log.i("cask", "cask update: $status")
            updateMain.post { done(status) }
        }.start()
    }

    private fun apply(data: String, base: String, channel: String): String {
        val version = embeddedVersion()
        if (version.isEmpty()) return "refused: no runtime version in the app"
        if (!isValidId(channel)) return "refused: invalid update channel"
        val root = if (base.endsWith("/")) base else "$base/"
        if (!isAllowedUpdateUrl(root)) return "refused: insecure update URL"
        val manifestUrl = "${root}android/$version/$channel.json"
        val manifest = fetch(manifestUrl, MAX_MANIFEST_BYTES) ?: return "none"
        val header = fetch("$manifestUrl.sig", MAX_MANIFEST_BYTES)?.toString(Charsets.UTF_8) ?: return "refused: the signature does not verify"
        if (!verified(manifest, header)) return "refused: the signature does not verify"
        val json = try {
            JSONObject(manifest.toString(Charsets.UTF_8))
        } catch (_: kotlin.Exception) {
            return "refused: not a manifest"
        }
        val id = json.optString("id")
        if (!isValidId(id)) return "refused: invalid manifest id"
        if (json.optString("runtimeVersion") != version) return "refused: built for another runtime version"
        if (json.has("platform") && json.optString("platform") != "android") {
            return "refused: built for another platform"
        }
        if (json.has("channel") && json.optString("channel") != channel) {
            return "refused: built for another channel"
        }
        val store = updates(data)
        store.mkdirs()
        val manifestBuild: Long? = when {
            json.has("build") -> json.optLong("build", -1L).takeIf { it >= 0L }
            json.has("sequence") -> json.optLong("sequence", -1L).takeIf { it >= 0L }
            else -> null
        }
        val prevBuild = readBuildNumber(File(store, "current-build"))
        if (prevBuild != null) {
            if (manifestBuild == null || manifestBuild < prevBuild) {
                return "refused: downgrade rejected"
            }
        }
        if (id in bad(data)) return "refused: $id failed a launch"
        if (read(File(store, "current")) == id) return "current"

        // staged under a name no launch reads, swapped in only once every asset is there and checks
        val staging = File(store, ".staging-$id")
        staging.deleteRecursively()
        val assets = kotlin.collections.mutableListOf(json.getJSONObject("launchAsset"))
        val rest: JSONArray = json.optJSONArray("assets") ?: JSONArray()
        for (index in 0 until rest.length()) assets.add(rest.getJSONObject(index))
        for (asset in assets) {
            val key = asset.optString("key")
            val path = asset.optString("url")
            val want = asset.optString("hash")
            if (!isSafeRelativePath(key) || !isSafeRelativePath(path)) return "refused: an asset could not be fetched"
            val bytes = fetch(root + path, MAX_ASSET_BYTES) ?: return "refused: an asset could not be fetched"
            if (hash(bytes) != want) return "refused: $key does not match its hash"
            val target = File(staging, key)
            target.parentFile?.mkdirs()
            target.writeBytes(bytes)
        }
        File(staging, ".runtime-version").writeText(version)
        val final = File(store, id)
        final.deleteRecursively()
        if (!staging.renameTo(final)) return "refused: the update could not be moved into place"
        File(store, "current").writeText(id)
        if (manifestBuild != null) {
            File(store, "current-build").writeText(manifestBuild.toString())
        }
        return "applied $id"
    }
}
