export interface Request {
  method: string
  url: string
  path: string
  query: string
  headers: Map<string, string>
  body: string
  dock: any
}

export function read(request: Request): string {
  return request.body
}
