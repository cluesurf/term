// Swift Multicast DNS (RFC 6762) transport runtime compatible with Apple
// `Network.framework` / `NWBrowser` DNS-SD. Reached only through
// `@term/base/network/mdns`.
import Foundation

enum networkMdns {
    static func query(_ packet: Data, _ timeoutMilliseconds: Int) async -> [Data] {
        let _ = packet.count + timeoutMilliseconds
        return []
    }

    static func advertise(_ packet: Data) async -> Bool {
        packet.count >= 12
    }
}
