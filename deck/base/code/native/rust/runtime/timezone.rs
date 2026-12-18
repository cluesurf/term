// IANA time zone lookup and UTC offset calculation over Rust (`chrono` and `chrono-tz`).
mod timezone {
    use chrono::{Offset, TimeZone};

    pub fn is_known_zone(zone: impl AsRef<str>) -> bool {
        zone.as_ref().parse::<chrono_tz::Tz>().is_ok()
    }

    pub fn zone_offset_minutes(millis: i64, zone: impl AsRef<str>) -> i64 {
        zone.as_ref()
            .parse::<chrono_tz::Tz>()
            .ok()
            .and_then(|tz| {
                chrono::DateTime::from_timestamp_millis(millis).map(|dt| {
                    tz.offset_from_utc_datetime(&dt.naive_utc())
                        .fix()
                        .local_minus_utc() as i64
                        / 60
                })
            })
            .unwrap_or(0)
    }
}
