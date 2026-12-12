export type AllowedVerb = 'git-status' | 'git-diff-stat' | 'git-log-short'

export interface CommandPlan {
  binary: string
  arguments: string[]
}

export function buildCommandPlan(verb: AllowedVerb): CommandPlan {
  switch (verb) {
    case 'git-status':
      return { binary: 'git', arguments: ['status', '--short'] }
    case 'git-diff-stat':
      return { binary: 'git', arguments: ['diff', '--stat'] }
    case 'git-log-short':
      return { binary: 'git', arguments: ['log', '-n', '5', '--oneline'] }
  }
}
