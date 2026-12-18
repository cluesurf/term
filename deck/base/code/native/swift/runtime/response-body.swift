// HTTP response body reader for Swift. The dock holds the raw `Data`; `text`
// decodes it as UTF-8, and `jsonBody` parses through `JSONSerialization`.
// Reached only through `@term/base/network/http/response`.
import Foundation

enum responseBody {
    static func text(_ raw: Any) -> String {
        let data = (raw as? Data) ?? Data()
        return String(data: data, encoding: .utf8) ?? ""
    }

    static func jsonBody(_ raw: Any) -> Any {
        let data = (raw as? Data) ?? Data()
        return (try? JSONSerialization.jsonObject(with: data)) as Any
    }
}
