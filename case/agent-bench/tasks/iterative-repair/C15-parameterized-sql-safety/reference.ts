export type SqlParam =
  | { kind: 'text'; value: string }
  | { kind: 'number'; value: number }

export interface PreparedQuery {
  statement: string
  parameters: SqlParam[]
}

export function findAccountQuery(handle: string): PreparedQuery {
  return {
    statement: 'SELECT id FROM accounts WHERE handle = ?',
    parameters: [{ kind: 'text', value: handle }],
  }
}
