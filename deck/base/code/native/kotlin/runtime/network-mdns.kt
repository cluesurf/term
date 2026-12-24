// Kotlin Multicast DNS (RFC 6762) transport runtime using
// `java.net.MulticastSocket` on 224.0.0.251:5353. Reached only through
// `@fate/base/network/mdns`.
object networkMdns {
    suspend fun query(packet: ByteArray, timeoutMilliseconds: Long): MutableList<ByteArray> {
        val timeoutMs = if (timeoutMilliseconds < 50L) 50 else timeoutMilliseconds.toInt()
        val results = mutableListOf<ByteArray>()
        try {
            val group = java.net.InetAddress.getByName("224.0.0.251")
            val socket = java.net.MulticastSocket()
            try {
                socket.soTimeout = timeoutMs
                val outPacket = java.net.DatagramPacket(packet, packet.size, group, 5353)
                socket.send(outPacket)
                val deadline = System.currentTimeMillis() + timeoutMs.toLong()
                val buffer = ByteArray(4096)
                while (System.currentTimeMillis() < deadline) {
                    val inPacket = java.net.DatagramPacket(buffer, buffer.size)
                    try {
                        socket.receive(inPacket)
                        if (inPacket.length > 0) {
                            results.add(buffer.copyOf(inPacket.length))
                        }
                    } catch (_: java.net.SocketTimeoutException) {
                        break
                    }
                }
            } finally {
                socket.close()
            }
        } catch (_: Throwable) {
        }
        return results
    }

    suspend fun advertise(packet: ByteArray): Boolean =
        try {
            val group = java.net.InetAddress.getByName("224.0.0.251")
            val socket = java.net.MulticastSocket()
            try {
                val outPacket = java.net.DatagramPacket(packet, packet.size, group, 5353)
                socket.send(outPacket)
                true
            } finally {
                socket.close()
            }
        } catch (_: Throwable) {
            false
        }
}
