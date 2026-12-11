export interface Request {
  method: string
  path: string
  body: string
}

export interface Response {
  status: number
  body: string
}

export function handleRequest(request: Request): Response {
  if (request.method === 'GET' && request.path === '/health') {
    return { status: 200, body: 'ok' }
  }
  if (request.method === 'GET' && request.path.startsWith('/users/')) {
    const identifier = request.path.slice('/users/'.length) || 'none'
    return { status: 200, body: `user:${identifier}` }
  }
  return { status: 404, body: 'not found' }
}
