// minimal-shim-ok: thin Browser Web API wrapper for @fate/device (clipboard, notification, battery, geolocation, permissions, share, connectivity, screen, haptics, window.open)
const browserDevice = (() => {
  const nav = (): Navigator | undefined =>
    typeof navigator !== 'undefined' ? navigator : undefined
  const win = (): Window | undefined =>
    typeof window !== 'undefined' ? window : undefined
  const errCode = (error: unknown): string => {
    const name = typeof error === 'object' && error !== null ? String((error as { name?: unknown }).name ?? '') : ''
    if (name === 'NotAllowedError' || name === 'SecurityError') return 'denied'
    if (name === 'AbortError') return 'cancelled'
    return `failed:${error instanceof Error ? error.message : String(error)}`
  }

  return {
    clipboardRead: async (): Promise<string> => {
      const api = nav()?.clipboard
      if (!api || typeof api.readText !== 'function') return 'unavailable'
      try {
        const text = await api.readText()
        return text.length > 0 ? `value:${text}` : 'none'
      } catch (error) {
        return errCode(error)
      }
    },
    clipboardWrite: async (value: string): Promise<string> => {
      const api = nav()?.clipboard
      if (!api || typeof api.writeText !== 'function') return 'unavailable'
      try {
        await api.writeText(value)
        return 'ok'
      } catch (error) {
        return errCode(error)
      }
    },
    permissionStatus: async (kind: string): Promise<string> => {
      const permissions = nav()?.permissions
      if (!permissions || typeof permissions.query !== 'function') return 'unavailable'
      const mapped = kind === 'location' ? 'geolocation' : kind
      try {
        const status = await permissions.query({ name: mapped as PermissionName })
        return status.state === 'prompt' ? 'undetermined' : status.state
      } catch {
        return 'unavailable'
      }
    },
    notificationSend: async (title: string, body: string): Promise<string> => {
      if (typeof Notification === 'undefined') return 'unavailable'
      if (Notification.permission === 'denied') return 'denied'
      if (Notification.permission !== 'granted') {
        const next = await Notification.requestPermission()
        if (next !== 'granted') return 'denied'
      }
      new Notification(title, { body })
      return `ok:web-${Date.now()}`
    },
    batteryRead: async (): Promise<string> => {
      const fn = (nav() as { getBattery?: () => Promise<{ level: number; charging: boolean }> } | undefined)?.getBattery
      if (typeof fn !== 'function') return 'unsupported'
      try {
        const info = await fn.call(nav())
        const state = info.charging ? (info.level >= 1 ? 'full' : 'charging') : 'unplugged'
        return `ok:${info.level}:${state}`
      } catch (error) {
        return errCode(error)
      }
    },
    locationCurrent: async (highAccuracy: boolean, maximumAge: number): Promise<string> => {
      const geo = nav()?.geolocation
      if (!geo || typeof geo.getCurrentPosition !== 'function') return 'unavailable'
      return new Promise((resolve) => {
        geo.getCurrentPosition(
          (pos) => resolve(`ok:${pos.coords.latitude}:${pos.coords.longitude}:${pos.coords.accuracy}:${pos.timestamp}`),
          (err) => resolve(err.code === 1 ? 'denied' : `failed:${err.message}`),
          { enableHighAccuracy: highAccuracy, maximumAge },
        )
      })
    },
    shareContent: async (title: string, text: string, url: string): Promise<string> => {
      const fn = nav()?.share
      if (typeof fn !== 'function') return 'unsupported'
      try {
        const payload: ShareData = {}
        if (title) payload.title = title
        if (text) payload.text = text
        if (url) payload.url = url
        await fn.call(nav(), payload)
        return 'ok'
      } catch (error) {
        return errCode(error)
      }
    },
    connectivityRead: (): string => {
      const n = nav() as (Navigator & { connection?: { type?: string; saveData?: boolean } }) | undefined
      if (!n) return 'unsupported'
      const online = n.onLine ? 'online' : 'offline'
      const transport = n.connection?.type || (n.onLine ? 'other' : 'none')
      const metered = n.connection?.saveData ? '1' : '0'
      return `ok:${online}:${transport}:${metered}`
    },
    screenMetrics: (): string => {
      const w = win()
      if (!w || !w.screen) return 'unsupported'
      const dark = typeof w.matchMedia === 'function' && w.matchMedia('(prefers-color-scheme: dark)').matches
      return `ok:${w.screen.width}:${w.screen.height}:${w.devicePixelRatio || 1}:${dark ? 'dark' : 'light'}`
    },
    vibrate: (milliseconds: number): string => {
      const fn = nav()?.vibrate
      if (typeof fn !== 'function') return 'unavailable'
      return fn.call(nav(), milliseconds) ? 'ok' : 'unavailable'
    },
    openUrl: (url: string): string => {
      const w = win()
      if (!w || typeof w.open !== 'function') return 'unsupported'
      w.open(url, '_blank', 'noopener,noreferrer')
      return 'ok'
    },
  }
})()
