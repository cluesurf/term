export interface Account {
  name: string
  role: string
}

export function describeAccount(user: Account): string {
  return `${user.name} (${user.role})`
}
