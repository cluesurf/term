import { answerGivenType, answerHasType, answerIsHtml, answerIsRedirect, answerIsTreeCode, answerPathExtension, assetIsBinary, assetType } from "../answer-kind"
import { hashGetOrDefault } from "../../../../../base/code/hash"
import { handleRequest } from "../../http"
import type { Response, Server } from "../../http"

import { __termCaught, __TermStop } from "../../../../../runtime"

export const treeCodeLimit: number = 67108864

export const treeCodePackAbove: number = 256

function devHeaders(): Map<string, string> {
  const out: Map<string, string> = new Map<string, string>([])
  if (!(process.env.NODE_ENV === 'production')) {
    out.set("Cache-Control", "no-store")
  }
  return out
}

function withDev(given: Map<string, string>): Map<string, string> {
  return new Map([...devHeaders(), ...given])
}

function typedDev(type: string): Map<string, string> {
  const out: Map<string, string> = new Map<string, string>([])
  out.set("Content-Type", type)
  return new Map([...out, ...devHeaders()])
}

export function serve(server: Server, port: number): void {
  ;(process.getBuiltinModule('node:http') as typeof import('node:http')).createServer((
    incoming: any,
    outgoing: any
  ) => {
  answerIncoming(server, incoming, outgoing)
}).listen(port)
}

async function answerIncoming(server: Server, incoming: any, outgoing: any): Promise<void> {
  try {
    await answerRequest(server, incoming, outgoing)
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    const plain: Map<string, string> = new Map<string, string>([])
    plain.set("content-type", "text/plain; charset=UTF-8")
    ;((
      outgoing: {
        req?: { method?: string }
        writeHead: (status: number, headers: Record<string, string>) => void
        end: (body?: string | Uint8Array) => void
      },
      status: number,
      headers: Map<string,
      string>,
      given: string | Uint8Array | null
    ): void => { const body = outgoing.req?.method === 'HEAD' ? null : given; const record: Record<string, string> = {}; for (const [name, value] of headers) record[name] = value; if (body !== null && !Object.keys(record).some((name) => name.toLowerCase() === 'content-length')) record['content-length'] = String(typeof body === 'string' ? Buffer.byteLength(body) : body.byteLength); outgoing.writeHead(status, record); if (body === null) outgoing.end(); else outgoing.end(body) })(
      outgoing,
      500,
      plain,
      ("Internal Server Error"),
    )
  }
}

async function answerRequest(server: Server, incoming: any, outgoing: any): Promise<void> {
  const url: any = ((incoming: { url?: string; headers: { host?: string } }): URL => {
    const path = incoming.url || ''
    return /^https?:\/\//.test(path)
      ? new URL(path)
      : new URL(`http://${incoming.headers.host || 'localhost'}${path}`)
  })(incoming)
  const method: string = String((incoming as { method?: string }).method ?? 'GET')
  const headers: Map<string, string> = (
    (raw: string[]): Map<string,
    string> => { const headers = new Headers(); for (let at = 0; at < raw.length; at += 2) {
      if (!raw[at]!.startsWith(':')) headers.append(raw[at]!, raw[at + 1]!)
    } const out = new Map<string, string>(); headers.forEach((value, name) =>
      out.set(name.toLowerCase(), value)
    ); return out }
  )((incoming as { rawHeaders: string[] }).rawHeaders)
  let body: string = ""
  let refused: number = 0
  if (method !== "GET" && method !== "HEAD") {
    if (answerIsTreeCode(hashGetOrDefault(headers, "content-type", ""))) {
      let raw: any = await (async (incoming: AsyncIterable<Buffer>): Promise<Buffer> => {
        const parts: Buffer[] = []
        for await (const part of incoming) parts.push(part)
        return Buffer.concat(parts)
      })(incoming)
      if ((hashGetOrDefault(headers, "content-encoding", "").toLowerCase().trim()) === "zstd") {
        if (
          (typeof (process.getBuiltinModule('node:zlib') as { zstdCompressSync?: unknown }).zstdCompressSync === 'function')
        ) {
          raw = ((bytes: Buffer, limit: number): Buffer | undefined => {
            try {
              return (process.getBuiltinModule('node:zlib') as unknown as { zstdDecompressSync: (
                packed: Buffer,
                options: { maxOutputLength: number }
              ) => Buffer }).zstdDecompressSync(
                bytes,
                { maxOutputLength: limit },
              )
            } catch { return undefined }
          })(raw, treeCodeLimit)
          if ((raw == null)) {
            refused = 413
          }
        } else {
          refused = 415
        }
      }
      if (refused === 0) {
        body = (raw as Buffer).toString('base64')
      }
    } else {
      body = new TextDecoder().decode(
        (
          await (async (incoming: AsyncIterable<Buffer>): Promise<Buffer> => {
            const parts: Buffer[] = []
            for await (const part of incoming) parts.push(part)
            return Buffer.concat(parts)
          })(incoming)
        ) as Buffer
      )
    }
  }
  if (refused !== 0) {
    ;((
      outgoing: {
        req?: { method?: string }
        writeHead: (status: number, headers: Record<string, string>) => void
        end: (body?: string | Uint8Array) => void
      },
      status: number,
      headers: Map<string,
      string>,
      given: string | Uint8Array | null
    ): void => { const body = outgoing.req?.method === 'HEAD' ? null : given; const record: Record<string, string> = {}; for (const [name, value] of headers) record[name] = value; if (body !== null && !Object.keys(record).some((name) => name.toLowerCase() === 'content-length')) record['content-length'] = String(typeof body === 'string' ? Buffer.byteLength(body) : body.byteLength); outgoing.writeHead(status, record); if (body === null) outgoing.end(); else outgoing.end(body) })(
      outgoing,
      refused,
      devHeaders(),
      (""),
    )
  } else {
    const answer: Response = await Promise.resolve(handleRequest(
      server,
      {
        method: method,
        path: (url as URL).pathname,
        body: body,
        headers: headers,
        query: new Map((url as URL).searchParams),
      },
    ))
    await writeAnswer(outgoing, (url as URL).pathname, headers, answer)
  }
}

async function writeAnswer(
  outgoing: any,
  path: string,
  asked: Map<string,
  string>,
  answer: Response,
): Promise<void> {
  const out: string = answer.body
  const code: number = answer.status
  const given: Map<string, string> = answer.headers
  const redirect: boolean = answerIsRedirect(code)
  const proxied: boolean = code === 1
  const extension: string = answerPathExtension(path)
  const type: string = assetType(extension)
  if (answerIsTreeCode(answerGivenType(given)) && (!proxied && !redirect)) {
    writeTreeCode(outgoing, code, given, out, hashGetOrDefault(asked, "accept-encoding", ""))
  } else if (answerHasType(given) && (!proxied && !(redirect && out !== ""))) {
    ;((
      outgoing: {
        req?: { method?: string }
        writeHead: (status: number, headers: Record<string, string>) => void
        end: (body?: string | Uint8Array) => void
      },
      status: number,
      headers: Map<string,
      string>,
      given: string | Uint8Array | null
    ): void => { const body = outgoing.req?.method === 'HEAD' ? null : given; const record: Record<string, string> = {}; for (const [name, value] of headers) record[name] = value; if (body !== null && !Object.keys(record).some((name) => name.toLowerCase() === 'content-length')) record['content-length'] = String(typeof body === 'string' ? Buffer.byteLength(body) : body.byteLength); outgoing.writeHead(status, record); if (body === null) outgoing.end(); else outgoing.end(body) })(
      outgoing,
      code,
      withDev(given),
      out,
    )
  } else if (proxied && out !== "") {
    const upstream: any = await fetch(out).then(async (upstream: Response) =>
      ({
        bytes: Buffer.from(await upstream.arrayBuffer()),
        type: upstream.headers.get('content-type') ?? 'application/octet-stream',
      })
    )
    ;((__bind_headers) =>
      ((
        outgoing: {
          req?: { method?: string }
          writeHead: (status: number, headers: Record<string, string>) => void
          end: (body?: string | Uint8Array) => void
        },
        status: number,
        headers: Map<string,
        string>,
        given: string | Uint8Array | null
      ): void => { const body = outgoing.req?.method === 'HEAD' ? null : given; const record: Record<string, string> = {}; for (const [name, value] of headers) record[name] = value; if (body !== null && !Object.keys(record).some((name) => name.toLowerCase() === 'content-length')) record['content-length'] = String(typeof body === 'string' ? Buffer.byteLength(body) : body.byteLength); outgoing.writeHead(status, record); if (body === null) outgoing.end(); else outgoing.end(body) })(
        outgoing,
        200,
        __bind_headers,
        ((upstream as { bytes: Buffer }).bytes),
      )
    )(typedDev((upstream as { type: string }).type))
  } else if (redirect && out !== "") {
    const sent: Map<string, string> = new Map<string, string>([])
    sent.set("Location", out)
    ;((
      outgoing: {
        req?: { method?: string }
        writeHead: (status: number, headers: Record<string, string>) => void
        end: (body?: string | Uint8Array) => void
      },
      status: number,
      headers: Map<string,
      string>,
      given: string | Uint8Array | null
    ): void => { const body = outgoing.req?.method === 'HEAD' ? null : given; const record: Record<string, string> = {}; for (const [name, value] of headers) record[name] = value; if (body !== null && !Object.keys(record).some((name) => name.toLowerCase() === 'content-length')) record['content-length'] = String(typeof body === 'string' ? Buffer.byteLength(body) : body.byteLength); outgoing.writeHead(status, record); if (body === null) outgoing.end(); else outgoing.end(body) })(
      outgoing,
      code,
      sent,
      null,
    )
  } else if (type !== "") {
    if (assetIsBinary(extension)) {
      ;((
        outgoing: {
          req?: { method?: string }
          writeHead: (status: number, headers: Record<string, string>) => void
          end: (body?: string | Uint8Array) => void
        },
        status: number,
        headers: Map<string,
        string>,
        given: string | Uint8Array | null
      ): void => { const body = outgoing.req?.method === 'HEAD' ? null : given; const record: Record<string, string> = {}; for (const [name, value] of headers) record[name] = value; if (body !== null && !Object.keys(record).some((name) => name.toLowerCase() === 'content-length')) record['content-length'] = String(typeof body === 'string' ? Buffer.byteLength(body) : body.byteLength); outgoing.writeHead(status, record); if (body === null) outgoing.end(); else outgoing.end(body) })(
        outgoing,
        code,
        typedDev(type),
        Buffer.from(out, 'base64'),
      )
    } else {
      ;((
        outgoing: {
          req?: { method?: string }
          writeHead: (status: number, headers: Record<string, string>) => void
          end: (body?: string | Uint8Array) => void
        },
        status: number,
        headers: Map<string,
        string>,
        given: string | Uint8Array | null
      ): void => { const body = outgoing.req?.method === 'HEAD' ? null : given; const record: Record<string, string> = {}; for (const [name, value] of headers) record[name] = value; if (body !== null && !Object.keys(record).some((name) => name.toLowerCase() === 'content-length')) record['content-length'] = String(typeof body === 'string' ? Buffer.byteLength(body) : body.byteLength); outgoing.writeHead(status, record); if (body === null) outgoing.end(); else outgoing.end(body) })(
        outgoing,
        code,
        typedDev(type),
        out,
      )
    }
  } else if (answerIsHtml(out)) {
    ;((
      outgoing: {
        req?: { method?: string }
        writeHead: (status: number, headers: Record<string, string>) => void
        end: (body?: string | Uint8Array) => void
      },
      status: number,
      headers: Map<string,
      string>,
      given: string | Uint8Array | null
    ): void => { const body = outgoing.req?.method === 'HEAD' ? null : given; const record: Record<string, string> = {}; for (const [name, value] of headers) record[name] = value; if (body !== null && !Object.keys(record).some((name) => name.toLowerCase() === 'content-length')) record['content-length'] = String(typeof body === 'string' ? Buffer.byteLength(body) : body.byteLength); outgoing.writeHead(status, record); if (body === null) outgoing.end(); else outgoing.end(body) })(
      outgoing,
      code,
      (new Map([...typedDev("text/html; charset=UTF-8"), ...given])),
      out,
    )
  } else {
    ;((
      outgoing: {
        req?: { method?: string }
        writeHead: (status: number, headers: Record<string, string>) => void
        end: (body?: string | Uint8Array) => void
      },
      status: number,
      headers: Map<string,
      string>,
      given: string | Uint8Array | null
    ): void => { const body = outgoing.req?.method === 'HEAD' ? null : given; const record: Record<string, string> = {}; for (const [name, value] of headers) record[name] = value; if (body !== null && !Object.keys(record).some((name) => name.toLowerCase() === 'content-length')) record['content-length'] = String(typeof body === 'string' ? Buffer.byteLength(body) : body.byteLength); outgoing.writeHead(status, record); if (body === null) outgoing.end(); else outgoing.end(body) })(
      outgoing,
      code,
      withDev(given),
      out,
    )
  }
}

function writeTreeCode(
  outgoing: any,
  code: number,
  given: Map<string,
  string>,
  out: string,
  accept: string,
): void {
  const plain: any = Buffer.from(out, 'base64')
  const sent: Map<string, string> = withDev(given)
  sent.set("Vary", "Accept-Encoding")
  let body: any = plain
  if (
    (typeof (process.getBuiltinModule('node:zlib') as { zstdCompressSync?: unknown }).zstdCompressSync === 'function')
      && (
        ((plain as Buffer).length) >= treeCodePackAbove
          && (
            accept.toLowerCase().split(',').some((part: string) =>
              part.trim().split(';')[0] === 'zstd' && !/;\s*q=0(\.0*)?\s*$/.test(part.trim())
            )
          )
      )
  ) {
    const packed: any = ((__bind_bytes) =>
      (
        process.getBuiltinModule('node:zlib') as unknown as { zstdCompressSync: (plain: Buffer) => Buffer }
      ).zstdCompressSync(__bind_bytes as Buffer)
    )(plain)
    if (((packed as Buffer).length) < ((plain as Buffer).length)) {
      sent.set("Content-Encoding", "zstd")
      body = packed
    }
  }
  ;((__bind_body) =>
    ((
      outgoing: {
        req?: { method?: string }
        writeHead: (status: number, headers: Record<string, string>) => void
        end: (body?: string | Uint8Array) => void
      },
      status: number,
      headers: Map<string,
      string>,
      given: string | Uint8Array | null
    ): void => { const body = outgoing.req?.method === 'HEAD' ? null : given; const record: Record<string, string> = {}; for (const [name, value] of headers) record[name] = value; if (body !== null && !Object.keys(record).some((name) => name.toLowerCase() === 'content-length')) record['content-length'] = String(typeof body === 'string' ? Buffer.byteLength(body) : body.byteLength); outgoing.writeHead(status, record); if (body === null) outgoing.end(); else outgoing.end(body) })(
      outgoing,
      code,
      sent,
      __bind_body,
    )
  )(body)
}
