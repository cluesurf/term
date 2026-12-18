// Node DNS-over-HTTPS (RFC 8484) transport runtime using Node's built-in
// `fetch` with `application/dns-message` and `application/dns-json`. Reached
// only through `@term/base/network/doh`.
const networkDoh = {
  postWire: async (
    endpoint: string,
    wirePacket: Uint8Array,
    timeoutMilliseconds: number,
  ): Promise<Array<string>> => {
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'content-type': 'application/dns-message',
          accept: 'application/dns-message',
        },
        body: new Uint8Array(wirePacket),
        signal: AbortSignal.timeout(
          Math.max(100, Math.trunc(timeoutMilliseconds)),
        ),
      })
      if (!response.ok) {
        return ['error', `DoH wire HTTP status ${String(response.status)}`]
      }
      const raw = new Uint8Array(await response.arrayBuffer())
      return ['ok', Buffer.from(raw).toString('base64')]
    } catch (problem: unknown) {
      const message =
        problem instanceof Error ? problem.message : String(problem)
      return ['error', message]
    }
  },

  getJson: async (
    endpoint: string,
    domain: string,
    recordType: number,
    timeoutMilliseconds: number,
  ): Promise<Array<string>> => {
    try {
      const separator = endpoint.includes('?') ? '&' : '?'
      const targetUrl =
        `${endpoint}${separator}name=${encodeURIComponent(domain)}` +
        `&type=${String(Math.trunc(recordType))}`
      const response = await fetch(targetUrl, {
        method: 'GET',
        headers: {
          accept: 'application/dns-json',
        },
        signal: AbortSignal.timeout(
          Math.max(100, Math.trunc(timeoutMilliseconds)),
        ),
      })
      if (!response.ok) {
        return ['error', `DoH JSON HTTP status ${String(response.status)}`]
      }
      const bodyText = await response.text()
      return ['ok', bodyText]
    } catch (problem: unknown) {
      const message =
        problem instanceof Error ? problem.message : String(problem)
      return ['error', message]
    }
  },
}
