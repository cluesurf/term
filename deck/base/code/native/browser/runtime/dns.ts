// DNS over DNS-over-HTTPS (the browser has no raw resolver). Queries a public DoH endpoint for A records and reads the
// addresses out of the JSON answer. Public names only: localhost and private hosts are not resolvable this way.
const dns = (() => {
  const queryEndpoint = async (
    endpoint: string,
    hostname: string,
  ): Promise<Array<string>> => {
    const separator = endpoint.includes('?') ? '&' : '?'
    const url = `${endpoint}${separator}name=${encodeURIComponent(hostname)}&type=A`
    const response = await fetch(url, {
      headers: { accept: 'application/dns-json' },
    })
    const data = (await response.json()) as {
      Answer?: Array<{ type: number; data: string }>
    }
    return (data.Answer ?? [])
      .filter(answer => answer.type === 1)
      .map(answer => answer.data)
  }

  const query = async (hostname: string): Promise<Array<string>> =>
    queryEndpoint('https://cloudflare-dns.com/dns-query', hostname)

  return {
    resolve: query,
    resolveOne: async (hostname: string): Promise<string> =>
      (await query(hostname))[0] ?? '',
    resolveEndpoint: queryEndpoint,
  }
})()
