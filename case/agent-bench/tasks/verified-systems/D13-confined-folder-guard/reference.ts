export type PathDecision =
  | { kind: 'safe'; relative: string }
  | { kind: 'rejected'; reason: string }

export function validateConfinedPath(candidate: string): PathDecision {
  if (candidate.length === 0) {
    return { kind: 'rejected', reason: 'empty path' }
  }
  if (candidate.startsWith('/') || candidate.startsWith('\\')) {
    return { kind: 'rejected', reason: 'absolute path refused' }
  }
  if (candidate.includes('\\')) {
    return { kind: 'rejected', reason: 'backslash refused' }
  }
  for (const segment of candidate.split('/')) {
    if (segment === '' || segment === '.' || segment === '..') {
      return { kind: 'rejected', reason: 'traversal segment refused' }
    }
  }
  return { kind: 'safe', relative: candidate }
}
