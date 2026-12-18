import Foundation

// Structured exception inspection and cause-chain traversal over Swift.
enum error {
    static func readExceptionFlow(_ raised: TermException) -> [String] {
        return raised.flow
    }

    static func exceptionSite(_ raised: TermException) -> Any {
        return () as Any
    }

    static func exceptionBase(_ raised: TermException) -> Any {
        return raised.base ?? (() as Any)
    }

    static func causePresent(_ value: Any) -> Bool {
        return !(value is Void)
    }

    static func causeIsSome(_ value: Any) -> Bool {
        return false
    }

    static func causeNext(_ value: Any) -> Any {
        return (value as? TermException)?.base ?? (() as Any)
    }

    static func causeSame(_ left: Any, _ right: Any) -> Bool {
        return false
    }

    static func causeLabel(_ value: Any) -> String {
        if let entry = value as? TermException {
            if !entry.form.isEmpty && !entry.note.isEmpty {
                return "\(entry.form): \(entry.note)"
            }
            if !entry.note.isEmpty {
                return entry.note
            }
            return entry.form
        }
        if let text = value as? String {
            return text
        }
        return ""
    }
}
