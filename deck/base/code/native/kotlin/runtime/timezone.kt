// IANA time zone lookup and UTC offset calculation over Kotlin (`java.time`).
object timezone {
    fun isKnownZone(zone: String): Boolean =
        java.time.ZoneId.getAvailableZoneIds().contains(zone)

    fun zoneOffsetMinutes(millis: Long, zone: String): Long =
        (java.time.ZoneId.of(zone)
            .rules
            .getOffset(java.time.Instant.ofEpochMilli(millis))
            .totalSeconds / 60)
            .toLong()
}
