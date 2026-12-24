// Over-the-air page updates on Apple (native-dom-0016): the client half. The publisher is
// deck/command/code/work/self/page-update.tree, which documents the layout. Reached through ../cask.tree as
// `caskUpdate.launchPath`, `caskUpdate.check`, `caskUpdate.ready`.
//
// What a launch does, in Expo's order (expo-updates AppLoaderTask.swift, read 2026-10-02):
//
//   1. a launch that never reached its first render marks the update it ran as bad, and the next launch does not
//      run it again. The embedded page is always the floor
//   2. the newest downloaded update that matches this binary's runtime version and is not bad is the page to load
//   3. in the background, the newest published update for this platform, runtime version and channel is fetched,
//      its signature checked against the key inside the app, its runtime version checked again, every asset
//      checked against its hash, staged, and swapped in whole. It is used from the NEXT launch, never under a page
//      already running
//
// Nothing here trusts the network: a manifest is used only after its exact bytes verify against the app's own key, and
// an asset only after its sha256 equals the one the signed manifest names. A file:// base works as well as https://,
// which is how the tests serve updates.
//
// The signature is Ed25519 over the manifest's exact bytes, against `update-key.ed25519` (the 32 raw bytes of the
// public key). The verify is @fate/base's own: `eddsa.verify`, the runtime its cryptography/signature `verify` forwards
// to on Swift, which ../cask.tree docks so it is in every cask program. It is called here, off the main thread, because
// a Term task cannot run there.
import CryptoKit
import Foundation

enum caskUpdate {
    private static let maxManifestBytes = 1024 * 1024
    private static let maxAssetBytes = 32 * 1024 * 1024
    private static let fetchTimeoutSeconds: TimeInterval = 30

    private static func allowFileUpdates() -> Bool {
        ProcessInfo.processInfo.environment["CASK_ALLOW_FILE_UPDATES"] == "1"
    }

    private static func isValidId(_ id: String) -> Bool {
        guard !id.isEmpty, id.count <= 128, id != ".", id != "..", !id.hasPrefix(".") else {
            return false
        }
        return id.unicodeScalars.allSatisfy { scalar in
            let v = scalar.value
            return (v >= 48 && v <= 57) || (v >= 65 && v <= 90) || (v >= 97 && v <= 122) || v == 46 || v == 95 || v == 45
        }
    }

    private static func isSafeRelativePath(_ path: String) -> Bool {
        if path.isEmpty || path.hasPrefix("/") || path.contains("\\") || path.contains("\0") || path.contains(":") {
            return false
        }
        for segment in path.split(separator: "/", omittingEmptySubsequences: false) {
            if segment.isEmpty || segment == "." || segment == ".." {
                return false
            }
        }
        return true
    }

    private static func isAllowedUpdateURL(_ url: URL) -> Bool {
        let raw = url.absoluteString
        if raw.contains("\0") || raw.contains("\r") || raw.contains("\n") {
            return false
        }
        let scheme = url.scheme?.lowercased()
        if scheme == "https" {
            return true
        }
        if scheme == "file" && allowFileUpdates() {
            return true
        }
        return false
    }

    private static func readBuildNumber(_ url: URL) -> Int64? {
        guard let text = read(url) else { return nil }
        return Int64(text)
    }

    // what the runtime knows about this binary, all of it shipped inside the app at build time
    private static func embeddedVersion(_ resources: String) -> String {
        (try? String(contentsOfFile: "\(resources)/runtime-version", encoding: .utf8))?
            .trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
    }

    private static func platform() -> String {
        #if os(iOS)
        return "ios"
        #else
        return "macos"
        #endif
    }

    private static func updates(_ data: String) -> URL {
        URL(fileURLWithPath: data, isDirectory: true).appendingPathComponent("updates", isDirectory: true)
    }

    private static func read(_ url: URL) -> String? {
        (try? String(contentsOf: url, encoding: .utf8))?.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private static func bad(_ data: String) -> Set<String> {
        Set((read(updates(data).appendingPathComponent("bad")) ?? "").split(separator: "\n").map(String.init))
    }

    private static func markBad(_ data: String, _ id: String) {
        let file = updates(data).appendingPathComponent("bad")
        let lines = (read(file) ?? "").split(separator: "\n").map(String.init) + [id]
        try? lines.joined(separator: "\n").write(to: file, atomically: true, encoding: .utf8)
    }

    // the page directory to load: `resources/page` as shipped, or the newest good update. Also records which update
    // this launch runs, so a crash before `ready` is known about at the next launch
    static func launchPath(_ resources: String, _ page: String, _ data: String) -> String {
        let embedded = "\(resources)/\(page)"
        let root = updates(data)
        try? FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
        let launching = root.appendingPathComponent("launching")

        // step 1: the last launch never reached its first render. Its update is bad, and if it was the current one,
        // nothing is current: the shipped page runs until a newer good update arrives
        if let failed = read(launching), !failed.isEmpty {
            markBad(data, failed)
            if read(root.appendingPathComponent("current")) == failed {
                try? FileManager.default.removeItem(at: root.appendingPathComponent("current"))
            }
            try? FileManager.default.removeItem(at: launching)
        }

        // step 2
        guard let id = read(root.appendingPathComponent("current")), isValidId(id), !bad(data).contains(id) else {
            return embedded
        }
        let dir = root.appendingPathComponent(id, isDirectory: true)
        guard read(dir.appendingPathComponent(".runtime-version")) == embeddedVersion(resources),
              FileManager.default.fileExists(atPath: dir.appendingPathComponent("index.html").path)
        else {
            return embedded
        }
        try? id.write(to: launching, atomically: true, encoding: .utf8)
        return dir.path
    }

    // the first render happened: whatever this launch ran is good
    static func ready(_ data: String) {
        try? FileManager.default.removeItem(at: updates(data).appendingPathComponent("launching"))
    }

    // `sig=":<base64>:", keyid="root", alg="ed25519"`, the form the publisher writes. A line naming any other
    // algorithm is no signature
    private static func signature(_ header: String) -> Data? {
        guard header.contains("alg=\"ed25519\""),
              let start = header.range(of: "sig=\":"),
              let end = header.range(of: ":\"", range: start.upperBound..<header.endIndex)
        else { return nil }
        return Data(base64Encoded: String(header[start.upperBound..<end.lowerBound]))
    }

    private static func verified(_ manifest: Data, _ header: String, _ resources: String) -> Bool {
        guard let key = FileManager.default.contents(atPath: "\(resources)/update-key.ed25519"),
              let sig = signature(header)
        else { return false }
        return eddsa.verify(key, manifest, sig)
    }

    // base64url sha256, the manifest's encoding
    private static func hash(_ bytes: Data) -> String {
        Data(SHA256.hash(data: bytes))
            .base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }

    private static func fetch(_ url: URL, maxBytes: Int) -> Data? {
        guard isAllowedUpdateURL(url) else { return nil }
        if url.isFileURL {
            guard let attrs = try? FileManager.default.attributesOfItem(atPath: url.path),
                  let size = (attrs[.size] as? NSNumber)?.intValue,
                  size <= maxBytes,
                  let data = try? Data(contentsOf: url),
                  data.count <= maxBytes
            else { return nil }
            return data
        }
        let done = DispatchSemaphore(value: 0)
        var body: Data?
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: fetchTimeoutSeconds)
        request.httpMethod = "GET"
        let task = URLSession.shared.dataTask(with: request) { data, response, _ in
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            if status >= 200 && status < 300, let data = data, data.count <= maxBytes {
                body = data
            }
            done.signal()
        }
        task.resume()
        if done.wait(timeout: .now() + fetchTimeoutSeconds + 5) == .timedOut {
            task.cancel()
            return nil
        }
        return body
    }

    // fetch, check and stage the newest update, off the main thread, then call `done` ON THE MAIN THREAD with what
    // happened: `none`, `current`, `applied <id>`, or `refused: <reason>`. Never touches the page that is running. The
    // main thread, because what a program does next is usually open a window or load a page, which AppKit and UIKit
    // allow only there
    static func check(_ resources: String, _ data: String, _ base: String, _ channel: String, _ done: @escaping (String) -> Void) {
        DispatchQueue.global(qos: .utility).async {
            let status = apply(resources, data, base, channel)
            // CASK_TRACE=1 prints what every check concluded, the way the cask runtime prints the bridge
            if ProcessInfo.processInfo.environment["CASK_TRACE"] != nil {
                print("cask update: \(status)")
            }
            DispatchQueue.main.async { done(status) }
        }
    }

    private static func apply(_ resources: String, _ data: String, _ base: String, _ channel: String) -> String {
        let version = embeddedVersion(resources)
        guard !version.isEmpty, let root = URL(string: base.hasSuffix("/") ? base : "\(base)/") else {
            return "refused: no runtime version in the app"
        }
        guard isValidId(channel) else {
            return "refused: invalid update channel"
        }
        guard isAllowedUpdateURL(root) else {
            return "refused: insecure update URL"
        }
        let manifestURL = root.appendingPathComponent("\(platform())/\(version)/\(channel).json")
        guard let manifest = fetch(manifestURL, maxBytes: maxManifestBytes) else { return "none" }
        guard let header = fetch(manifestURL.appendingPathExtension("sig"), maxBytes: maxManifestBytes).flatMap({ String(data: $0, encoding: .utf8) }),
              verified(manifest, header, resources)
        else { return "refused: the signature does not verify" }
        guard let json = try? JSONSerialization.jsonObject(with: manifest) as? [String: Any],
              let id = json["id"] as? String,
              let launch = json["launchAsset"] as? [String: Any],
              let rest = json["assets"] as? [[String: Any]]
        else { return "refused: not a manifest" }
        guard isValidId(id) else {
            return "refused: invalid manifest id"
        }
        guard json["runtimeVersion"] as? String == version else {
            return "refused: built for another runtime version"
        }
        if let manifestPlatform = json["platform"] as? String, manifestPlatform != platform() {
            return "refused: built for another platform"
        }
        if let manifestChannel = json["channel"] as? String, manifestChannel != channel {
            return "refused: built for another channel"
        }
        let store = updates(data)
        try? FileManager.default.createDirectory(at: store, withIntermediateDirectories: true)
        let manifestBuild = (json["build"] as? NSNumber)?.int64Value ?? (json["sequence"] as? NSNumber)?.int64Value
        if let prevBuild = readBuildNumber(store.appendingPathComponent("current-build")) {
            guard let nextBuild = manifestBuild, nextBuild >= prevBuild else {
                return "refused: downgrade rejected"
            }
        }
        // a bad update is refused before anything else is asked of it
        if bad(data).contains(id) { return "refused: \(id) failed a launch" }
        if read(store.appendingPathComponent("current")) == id { return "current" }

        // staged under a name no launch reads, swapped in only once every asset is there and checks
        let staging = store.appendingPathComponent(".staging-\(id)", isDirectory: true)
        try? FileManager.default.removeItem(at: staging)
        for asset in [launch] + rest {
            guard let key = asset["key"] as? String, let path = asset["url"] as? String, let want = asset["hash"] as? String,
                  isSafeRelativePath(key), isSafeRelativePath(path),
                  let bytes = fetch(root.appendingPathComponent(path), maxBytes: maxAssetBytes)
            else { return "refused: an asset could not be fetched" }
            guard hash(bytes) == want else { return "refused: \(key) does not match its hash" }
            let target = staging.appendingPathComponent(key)
            try? FileManager.default.createDirectory(at: target.deletingLastPathComponent(), withIntermediateDirectories: true)
            guard (try? bytes.write(to: target)) != nil else { return "refused: \(key) could not be written" }
        }
        try? version.write(to: staging.appendingPathComponent(".runtime-version"), atomically: true, encoding: .utf8)
        let final = store.appendingPathComponent(id, isDirectory: true)
        try? FileManager.default.removeItem(at: final)
        guard (try? FileManager.default.moveItem(at: staging, to: final)) != nil else {
            return "refused: the update could not be moved into place"
        }
        try? id.write(to: store.appendingPathComponent("current"), atomically: true, encoding: .utf8)
        if let nextBuild = manifestBuild {
            try? String(nextBuild).write(to: store.appendingPathComponent("current-build"), atomically: true, encoding: .utf8)
        }
        return "applied \(id)"
    }
}
