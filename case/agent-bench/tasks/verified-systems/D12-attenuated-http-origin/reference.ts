export type OriginDecision =
  | { kind: 'permitted'; target: string }
  | { kind: 'denied'; reason: string }

export function checkOriginPrefix(allowedOrigin: string, targetUrl: string): OriginDecision {
  if (targetUrl === allowedOrigin || targetUrl.startsWith(`${allowedOrigin}/`)) {
    return { kind: 'permitted', target: targetUrl }
  }
  return { kind: 'denied', reason: 'origin not in allowlist' }
}

export function authorizeEndpoint(
  allowedOrigins: readonly string[],
  targetUrl: string,
): OriginDecision {
  for (const origin of allowedOrigins) {
    const decision = checkOriginPrefix(origin, targetUrl)
    if (decision.kind === 'permitted') {
      return decision
    }
  }
  return { kind: 'denied', reason: 'endpoint outside allowed origins' }
}
