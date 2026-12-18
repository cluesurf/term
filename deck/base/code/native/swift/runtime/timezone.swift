import Foundation

// IANA time zone lookup and UTC offset calculation over Swift Foundation.
enum timezone {
    static func isKnownZone(_ zone: String) -> Bool {
        return TimeZone(identifier: zone) != nil
    }

    static func zoneOffsetMinutes(_ millis: Int, _ zone: String) -> Int {
        guard let tz = TimeZone(identifier: zone) else {
            return 0
        }
        let date = Date(timeIntervalSince1970: Double(millis) / 1000.0)
        return tz.secondsFromGMT(for: date) / 60
    }
}
