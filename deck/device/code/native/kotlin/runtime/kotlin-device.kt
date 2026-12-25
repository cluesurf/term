// minimal-shim-ok: thin JVM headless-safe clipboard and Desktop URL launcher bridge with fail-closed fallback
import java.awt.Desktop
import java.awt.GraphicsEnvironment
import java.awt.Toolkit
import java.awt.datatransfer.DataFlavor
import java.awt.datatransfer.StringSelection
import java.net.URI

object kotlinDevice {
    fun clipboardRead(): String {
        if (GraphicsEnvironment.isHeadless()) return "unavailable"
        return try {
            val clipboard = Toolkit.getDefaultToolkit().systemClipboard
            if (!clipboard.isDataFlavorAvailable(DataFlavor.stringFlavor)) return "none"
            val value = clipboard.getData(DataFlavor.stringFlavor) as? String ?: return "none"
            if (value.isEmpty()) "none" else "value:$value"
        } catch (_: Throwable) {
            "unavailable"
        }
    }

    fun clipboardWrite(value: String): String {
        if (GraphicsEnvironment.isHeadless()) return "unavailable"
        return try {
            Toolkit.getDefaultToolkit().systemClipboard.setContents(StringSelection(value), null)
            "ok"
        } catch (error: Throwable) {
            "failed:${error.message ?: "clipboard write failed"}"
        }
    }

    fun openUrl(raw: String): String {
        if (GraphicsEnvironment.isHeadless() || !Desktop.isDesktopSupported()) return "unsupported"
        return try {
            val desktop = Desktop.getDesktop()
            if (!desktop.isSupported(Desktop.Action.BROWSE)) return "unsupported"
            desktop.browse(URI(raw))
            "ok"
        } catch (error: Throwable) {
            "failed:${error.message ?: "open url failed"}"
        }
    }
}
