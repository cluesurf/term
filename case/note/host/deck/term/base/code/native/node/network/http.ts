import { listPush } from "../../../list"

declare const AbortSignal: any
const httpAbort: any = typeof AbortSignal === "undefined" ? undefined : AbortSignal
declare const Math: any
const httpMath: any = typeof Math === "undefined" ? undefined : Math
declare const httpExchange: any
import { __termCaught, __TermStop, __termHost, __termText_length } from "../../../../../runtime"

export function httpInit(method: string, body: string, header: any, timeout: number): any {
  const signal: any = httpAbort.timeout(httpMath.max(0, timeout))
  const headers: any = Object.fromEntries(header)
  if (__termText_length(body) > 0) {
    return ({ method: method, headers: headers, signal: signal, body: body })
  }
  return ({ method: method, headers: headers, signal: signal })
}

export async function sendRequest(
  method: string,
  url: string,
  body: string,
  header: Map<string,
  string>,
  timeout: number,
): Promise<string[]> {
  const init: any = httpInit(method, body, header, timeout)
  try {
    const response: any = await fetch(url, init)
    const content: string = __termHost(await response.text(), "string", "content")
    const out: string[] = ([] as string[])
    out.push("ok")
    out.push(String(response.status))
    out.push(content)
    const each: (a0: string, a1: any) => void = (value: string, name: any) => {
  out.push(name.toLowerCase())
  out.push(value)
}
    const headers: any = response.headers
    headers.forEach(each)
    return out
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    let kind: string = "outage"
    const name: string = String(problem?.name)
    if (name === "TimeoutError" || name === "AbortError") {
      kind = "timeout"
    }
    const failed: string[] = ([] as string[])
    failed.push(kind)
    failed.push(String(problem))
    return failed
  }
}

export async function exchangeOpen(
  method: string,
  url: string,
  body: Uint8Array,
  header: Map<string,
  string>,
  timeout: number,
  follow: boolean,
): Promise<string[]> {
  return await httpExchange.open(method, url, body, header, timeout, follow)
}

export async function exchangeRead(ticket: number, room: number): Promise<Uint8Array> {
  return await httpExchange.read(ticket, room)
}

export async function exchangeReadPart(
  ticket: number,
  room: number,
  timeout: number,
): Promise<Uint8Array> {
  return await httpExchange.readPart(ticket, room, timeout)
}

export function exchangeFault(ticket: number): string[] {
  return httpExchange.fault(ticket)
}

export function exchangeCancel(ticket: number): void {
  httpExchange.cancel(ticket)
}
