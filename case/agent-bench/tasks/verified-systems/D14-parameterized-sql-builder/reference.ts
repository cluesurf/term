export type SqlParam =
  | { kind: 'text'; value: string }
  | { kind: 'number'; value: number }

export interface BoundStatement {
  template: string
  values: SqlParam[]
}

export type AccountFilter =
  | { kind: 'by-handle'; handle: string }
  | { kind: 'by-minimum-score'; minimumScore: number }
  | { kind: 'by-handle-and-score'; handle: string; minimumScore: number }

export function compileAccountQuery(filter: AccountFilter): BoundStatement {
  switch (filter.kind) {
    case 'by-handle':
      return {
        template: 'SELECT id, handle FROM accounts WHERE handle = ?',
        values: [{ kind: 'text', value: filter.handle }],
      }
    case 'by-minimum-score':
      return {
        template: 'SELECT id, handle FROM accounts WHERE score >= ?',
        values: [{ kind: 'number', value: filter.minimumScore }],
      }
    case 'by-handle-and-score':
      return {
        template: 'SELECT id, handle FROM accounts WHERE handle = ? AND score >= ?',
        values: [
          { kind: 'text', value: filter.handle },
          { kind: 'number', value: filter.minimumScore },
        ],
      }
  }
}
