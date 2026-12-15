import type { Request } from "../../../network/server/request"
import type { Response } from "../../../network/server/response"
import type { Server } from "../../../network/server"

declare const server: any

export function serverServe(
  port: number,
  host: string,
  handler: (a0: Request) => Response,
  secure: boolean,
  certificate: string,
  key: string,
): void {
  server.serve(port, host, handler, secure, certificate, key)
}

export async function serverStart(
  port: number,
  host: string,
  handler: (a0: Request) => Response,
  secure: boolean,
  certificate: string,
  key: string,
): Promise<Server> {
  const raw: any = await server.start(port, host, handler, secure, certificate, key)
  return { dock: raw, host: host, port: boundPort(raw) }
}

export function boundPort(raw: any): number {
  return server.port(raw)
}

export async function serverStop(running: Server): Promise<void> {
  await server.stop(running.dock)
}

export function streamOpen(): number {
  return server.flow()
}

export function streamWrite(id: number, chunk: string): boolean {
  return server.feed(id, chunk)
}

export function streamClose(id: number): void {
  server.shut(id)
}

export function streamGone(id: number): boolean {
  return server.gone(id)
}
