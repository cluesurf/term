export type FetchOutcome =
  | { kind: 'ok'; body: string }
  | { kind: 'failed'; reason: string }

export async function fetchAllowed(allowedOrigin: string, targetUrl: string): Promise<FetchOutcome> {
  let parsed: URL
  try {
    parsed = new URL(targetUrl)
  } catch {
    return { kind: 'failed', reason: 'invalid url' }
  }
  if (parsed.origin !== allowedOrigin) {
    return { kind: 'failed', reason: 'origin not allowed' }
  }
  const response = await fetch(parsed.href, { redirect: 'error' })
  if (!response.ok) {
    return { kind: 'failed', reason: `status ${response.status}` }
  }
  return { kind: 'ok', body: await response.text() }
}
