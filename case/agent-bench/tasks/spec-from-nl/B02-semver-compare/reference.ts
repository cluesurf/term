export interface SemanticVersion {
  major: number
  minor: number
  patch: number
}

export function compareVersion(first: SemanticVersion, second: SemanticVersion): number {
  if (first.major !== second.major) {
    return first.major < second.major ? -1 : 1
  }
  if (first.minor !== second.minor) {
    return first.minor < second.minor ? -1 : 1
  }
  if (first.patch !== second.patch) {
    return first.patch < second.patch ? -1 : 1
  }
  return 0
}
