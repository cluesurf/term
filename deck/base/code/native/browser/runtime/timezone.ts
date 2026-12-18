// IANA time zone lookup and UTC offset calculation over browser Intl.
const timezone = {
  isKnownZone: (zone: string): boolean => {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: zone })
      return true
    } catch {
      return false
    }
  },

  zoneOffsetMinutes: (millis: number, zone: string): number => {
    const at = Math.floor(millis / 1000) * 1000
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    })
    const parts: Record<string, string> = {}
    for (const part of formatter.formatToParts(new Date(at))) {
      parts[part.type] = part.value
    }
    const wall = Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour),
      Number(parts.minute),
      Number(parts.second),
    )
    return Math.round((wall - at) / 60000)
  },
}
