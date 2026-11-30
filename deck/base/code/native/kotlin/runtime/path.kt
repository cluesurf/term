import java.io.File

// Path manipulation over java.io.File. The file extension carries its leading dot.
object path {
    fun join(base: String, name: String): String = File(base, name).path
    // as node's dirname answers: the root's directory is the root, and a bare name's or the empty text's is `.`.
    // File.parent is null for all three, and the empty text it fell back to sent a walk up the folders on into the
    // working directory (items 1807 and 1821)
    fun directory(target: String): String = File(target).parent ?: if (target.startsWith("/")) "/" else "."
    fun fileName(target: String): String = File(target).name
    fun fileExtension(target: String): String {
        val value = File(target).extension
        return if (value.isEmpty()) "" else ".$value"
    }
    fun isAbsolute(target: String): Boolean = File(target).isAbsolute
}
