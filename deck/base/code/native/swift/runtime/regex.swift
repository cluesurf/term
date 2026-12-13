import Foundation

// The one regex primitive over NSRegularExpression (ICU), with a thread-safe bounded 256-entry LRU
// cache and zero whole-string Unicode scalar array copies. Turns UTF-16 offsets into code point
// offsets by advancing a `String.UnicodeScalarView.Index` cursor in O(matched span).
enum regex {
    private static let cacheLimit = 256
    private static let cacheLock = NSLock()
    private static var cacheTick: UInt64 = 0
    private static var compiled: [String: (UInt64, NSRegularExpression)] = [:]

    private static func getEngine(_ pattern: String) -> NSRegularExpression? {
        cacheLock.lock()
        cacheTick &+= 1
        let stamp = cacheTick
        if let entry = compiled[pattern] {
            compiled[pattern] = (stamp, entry.1)
            cacheLock.unlock()
            return entry.1
        }
        cacheLock.unlock()

        guard let made = try? NSRegularExpression(pattern: pattern) else {
            return nil
        }

        cacheLock.lock()
        cacheTick &+= 1
        let insertStamp = cacheTick
        if compiled.count >= cacheLimit && compiled[pattern] == nil {
            var oldestKey: String? = nil
            var oldestStamp = UInt64.max
            for (key, value) in compiled {
                if value.0 < oldestStamp {
                    oldestStamp = value.0
                    oldestKey = key
                }
            }
            if let key = oldestKey {
                compiled.removeValue(forKey: key)
            }
        }
        compiled[pattern] = (insertStamp, made)
        cacheLock.unlock()
        return made
    }

    static func search(_ pattern: String, _ text: String, _ from: Int) -> [Int] {
        // an engine that refuses the pattern answers [-2], never "no match": Term answers it with its own tier
        guard let engine = getEngine(pattern) else { return [-2] }
        if from < 0 { return [] }
        let scalars = text.unicodeScalars
        var startIndex = scalars.startIndex
        var unit = 0
        var point = 0
        while point < from && startIndex < scalars.endIndex {
            unit += scalars[startIndex].value > 0xFFFF ? 2 : 1
            startIndex = scalars.index(after: startIndex)
            point += 1
        }
        if point < from { return [] }
        let length = text.utf16.count
        guard let found = engine.firstMatch(
            in: text,
            options: [.withoutAnchoringBounds],
            range: NSRange(location: unit, length: length - unit)
        ) else {
            return []
        }
        // Captures can share the prefix before the match. Keep the original
        // search offset as a fallback for captures inside lookbehind.
        let anchor = found.range.location
        var anchorIndex = startIndex
        var base = from
        var currentUnit = unit
        while currentUnit < anchor && anchorIndex < scalars.endIndex {
            currentUnit += scalars[anchorIndex].value > 0xFFFF ? 2 : 1
            anchorIndex = scalars.index(after: anchorIndex)
            base += 1
        }
        func toPoint(_ at: Int) -> Int {
            var u = at >= anchor ? currentUnit : (at < unit ? 0 : unit)
            var p = at >= anchor ? base : (at < unit ? 0 : from)
            var idx = at >= anchor ? anchorIndex : (at < unit ? scalars.startIndex : startIndex)
            while u < at && idx < scalars.endIndex {
                u += scalars[idx].value > 0xFFFF ? 2 : 1
                idx = scalars.index(after: idx)
                p += 1
            }
            return p
        }
        var out: [Int] = []
        out.reserveCapacity(2 * found.numberOfRanges)
        out.append(base)
        out.append(toPoint(anchor + found.range.length))
        for group in 1..<found.numberOfRanges {
            let span = found.range(at: group)
            if span.location == NSNotFound {
                out.append(-1)
                out.append(-1)
            } else {
                out.append(toPoint(span.location))
                out.append(toPoint(span.location + span.length))
            }
        }
        return out
    }

    // every match left to right, none overlapping, in one pass: the width of one match's slots first (two per group,
    // group 0 the whole match), then each match's slots in code points. After an empty match the search moves on one
    // code point, as the Term search does, so every engine iterates alike.
    static func searchAll(_ pattern: String, _ text: String) -> [Int] {
        // an engine that refuses the pattern answers [-2], never "no match": Term answers it with its own tier
        guard let engine = getEngine(pattern) else { return [-2] }
        var out: [Int] = [-1]
        let scalars = text.unicodeScalars
        let length = text.utf16.count
        // a cursor: the code point count and scalar index at a UTF-16 offset, moved forwards only
        var cursorUnit = 0
        var cursorPoint = 0
        var cursorIndex = scalars.startIndex
        // counted on from a known offset, or from the text's start for a group a lookbehind found before that offset
        func pointAt(
            _ at: Int,
            _ fromUnit: Int,
            _ fromPoint: Int,
            _ fromIndex: String.UnicodeScalarView.Index
        ) -> (Int, String.UnicodeScalarView.Index) {
            var u = at < fromUnit ? 0 : fromUnit
            var p = at < fromUnit ? 0 : fromPoint
            var idx = at < fromUnit ? scalars.startIndex : fromIndex
            while u < at && idx < scalars.endIndex {
                u += scalars[idx].value > 0xFFFF ? 2 : 1
                idx = scalars.index(after: idx)
                p += 1
            }
            return (p, idx)
        }
        var unit = 0
        while unit <= length {
            guard let found = engine.firstMatch(
                in: text,
                options: [.withoutAnchoringBounds],
                range: NSRange(location: unit, length: length - unit)
            ) else {
                break
            }
            let whole = found.range(at: 0)
            let (startPoint, startIndex) = pointAt(whole.location, cursorUnit, cursorPoint, cursorIndex)
            cursorUnit = whole.location
            cursorPoint = startPoint
            cursorIndex = startIndex
            out[0] = found.numberOfRanges * 2
            for group in 0..<found.numberOfRanges {
                let span = found.range(at: group)
                if span.location == NSNotFound {
                    out.append(-1)
                    out.append(-1)
                } else {
                    let (groupStart, groupStartIdx) = pointAt(span.location, whole.location, startPoint, startIndex)
                    let (groupEnd, _) = pointAt(span.location + span.length, span.location, groupStart, groupStartIdx)
                    out.append(groupStart)
                    out.append(groupEnd)
                }
            }
            let end = whole.location + whole.length
            if whole.length > 0 {
                unit = end
            } else {
                let (_, endIndex) = pointAt(end, whole.location, startPoint, startIndex)
                if endIndex < scalars.endIndex {
                    unit = end + (scalars[endIndex].value > 0xFFFF ? 2 : 1)
                } else {
                    break
                }
            }
        }
        return out
    }
}
