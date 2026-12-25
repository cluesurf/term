// minimal-shim-ok: thin Apple UIKit/AppKit clipboard and URL launcher bridge with fail-closed fallback
import Foundation
#if canImport(UIKit)
import UIKit
#elseif canImport(AppKit)
import AppKit
#endif

enum swiftDevice {
    static func clipboardRead() -> String {
        #if canImport(UIKit)
        if let value = UIPasteboard.general.string {
            return value.isEmpty ? "none" : "value:\(value)"
        }
        return "none"
        #elseif canImport(AppKit)
        if let value = NSPasteboard.general.string(forType: .string) {
            return value.isEmpty ? "none" : "value:\(value)"
        }
        return "none"
        #else
        return "unavailable"
        #endif
    }

    static func clipboardWrite(_ value: String) -> String {
        #if canImport(UIKit)
        UIPasteboard.general.string = value
        return "ok"
        #elseif canImport(AppKit)
        NSPasteboard.general.clearContents()
        return NSPasteboard.general.setString(value, forType: .string) ? "ok" : "failed:pasteboard write failed"
        #else
        return "unavailable"
        #endif
    }

    static func openUrl(_ raw: String) -> String {
        guard let url = URL(string: raw) else { return "failed:invalid url" }
        #if canImport(AppKit)
        return NSWorkspace.shared.open(url) ? "ok" : "unavailable"
        #else
        return "unsupported"
        #endif
    }
}
