// node HTTP/HTTPS server runtime: start a server that reads each request, hands a normalized request object to the seed
// handler, and writes the handler's response. The opaque handle a seed `server` holds is the node `http.Server`. Reached
// only through the public network/server API. Mirrors the tcp / udp / websocket runtime shims.
// `nodeHttp`, not `http`: this shim is prepended beside the HTTP client's (`runtime/http.ts`, `const http`), and a
// program loading both `network/server` and `network/http` declared `http` twice, so it could not serve and fetch at
// once (guides: library/network, 2026-10-04)
import * as nodeHttp from 'node:http'
import * as nodeHttps from 'node:https'

type SeedRequest = {
  method: string
  url: string
  path: string
  query: string
  headers: Map<string, string>
  body: string
  dock: nodeHttp.IncomingMessage
}

// `data` is a bytes body (network/server/response): when it holds a byte it is sent as it is and `body` is not read
// (item term-self-host-001-1326)
type SeedResponse = {
  status?: number
  headers?: Array<{ name: string; value: string }>
  body?: string
  data?: Uint8Array
  // the event stream the body is (network/server `open-stream`, item term-self-host-001-1048): a need-false maybe of
  // `{ id }`, which reaches here unboxed or as its variant
  stream?: unknown
}

type Handler = (
  request: SeedRequest,
) => SeedResponse | Promise<SeedResponse>

// one event stream: the response it writes to once its handler answers, what was written before that, and whether it
// is over (its peer left, or it was shut). `server` is the http.Server it answers on, so `stop` can close it
type ServerFlow = {
  res?: nodeHttp.ServerResponse
  server?: nodeHttp.Server
  waiting: string[]
  over: boolean
}

// the id of the event stream a response names, or undefined for none
const serverFlowOf = (stream: unknown): number | undefined => {
  if (stream === undefined || stream === null || typeof stream !== 'object') {
    return undefined
  }

  const value = stream as { form?: string; value?: { id?: unknown }; id?: unknown }

  if (value.form === 'none') {
    return undefined
  }

  const id = value.form === 'some' ? value.value?.id : value.id

  return typeof id === 'number' ? id : undefined
}

const server = {
  // the open event streams by number, and the next number (item 1048)
  flows: new Map<number, ServerFlow>(),
  flowNext: 1,
  // start a server on (port, host); resolves to the listening http.Server. With secure, serves HTTPS from the PEM cert/key.
  start: (
    port: number,
    host: string,
    handler: Handler,
    secure: boolean,
    certificate: string,
    key: string,
  ): Promise<nodeHttp.Server> =>
    new Promise(resolve => {
      // the server these requests come to, set once it is made below
      let listening: nodeHttp.Server | undefined
      const onRequest = (
        raw: nodeHttp.IncomingMessage,
        res: nodeHttp.ServerResponse,
      ): void => {
        const chunks: Buffer[] = []
        raw.on('data', chunk => chunks.push(chunk as Buffer))
        raw.on('end', () => {
          const body = Buffer.concat(chunks).toString('utf8')
          const url = new URL(raw.url ?? '/', 'http://localhost')
          // the request's `headers` is a Term hash of text to text, which is a Map on node: node's own record of them
          // answered no hash call (`has`, `get`), so a handler that read a header stopped the program (item
          // term-self-host-001-1050). Names are node's, in lower case; a header sent twice is node's one value
          const headers = new Map<string, string>()
          for (const [name, value] of Object.entries(raw.headers)) {
            if (value !== undefined) {
              headers.set(name, Array.isArray(value) ? value.join(', ') : value)
            }
          }
          const request: SeedRequest = {
            method: raw.method ?? 'GET',
            url: raw.url ?? '/',
            path: url.pathname,
            query: url.search.replace(/^\?/, ''),
            headers,
            body,
            dock: raw,
          }

          Promise.resolve(handler(request)).then(out => {
            // flatten the ordered header list to node's raw [name, value, ...] form, preserving order and duplicates
            const raw: string[] = []
            for (const header of out.headers ?? []) {
              raw.push(header.name, header.value)
            }
            res.writeHead(out.status ?? 200, raw)
            const id = serverFlowOf(out.stream)
            const flow = id === undefined ? undefined : server.flows.get(id)

            if (flow === undefined || flow.over) {
              res.end(out.data && out.data.length > 0 ? out.data : (out.body ?? ''))

              return
            }

            // an event stream: the head goes out now, what was written before it follows, and the response stays
            // open for the stream's writes until it is shut or its peer leaves
            flow.res = res
            flow.server = listening
            res.flushHeaders()
            for (const chunk of flow.waiting) {
              res.write(chunk)
            }
            flow.waiting = []
            res.on('close', () => {
              flow.over = true
              server.flows.delete(id!)
            })
          })
        })
      }

      const raw = secure
        ? nodeHttps.createServer({ cert: certificate, key }, onRequest)
        : nodeHttp.createServer(onRequest)

      listening = raw
      raw.listen(port, host, () => resolve(raw))
    }),

  // the port a listening server is bound to: the one the OS chose when `start` asked for port 0 (item
  // term-self-host-001-1326). A server that is not listening answers 0
  port: (raw: nodeHttp.Server): number => {
    const address = raw.address()

    return address !== null && typeof address === 'object' ? address.port : 0
  },

  // stop a running server, resolving when its port is released: close stops listening at once, and every kept-alive
  // connection with no request in flight is closed now rather than at its keep-alive timeout, which is what every
  // backend's stop does (item 1206). node 19 and later's close already closes them; saying it holds every node alike
  // An event stream still open on it is shut first: its connection is never idle, so close would wait on it forever
  stop: (raw: nodeHttp.Server): Promise<void> =>
    new Promise(resolve => {
      for (const [id, flow] of server.flows) {
        if (flow.server === raw) {
          server.shut(id)
        }
      }
      raw.close(() => resolve())
      raw.closeIdleConnections()
    }),

  // a new event stream's number (network/server `open-stream`, item 1048). It holds what is written to it until the
  // handler that opened it answers with it
  flow: (): number => {
    const id = server.flowNext
    server.flowNext += 1
    server.flows.set(id, { waiting: [], over: false })

    return id
  },

  // write a chunk to the event stream `id`: false once it is over (its peer left, or it was shut)
  feed: (id: number, chunk: string): boolean => {
    const flow = server.flows.get(id)

    if (flow === undefined || flow.over) {
      return false
    }

    if (flow.res === undefined) {
      flow.waiting.push(chunk)

      return true
    }

    if (flow.res.destroyed || flow.res.writableEnded) {
      flow.over = true
      server.flows.delete(id)

      return false
    }

    flow.res.write(chunk)

    return true
  },

  // close the event stream `id`: its peer reads the end of the body. One already over is left as it is
  shut: (id: number): void => {
    const flow = server.flows.get(id)

    if (flow === undefined) {
      return
    }

    flow.over = true
    server.flows.delete(id)
    flow.res?.end()
  },

  // whether the event stream `id` is over
  gone: (id: number): boolean => {
    const flow = server.flows.get(id)

    return flow === undefined || flow.over
  },

  // start a server and keep the process alive (node's http.Server holds the event loop open while listening). The
  // portable `serve` entry point: fire-and-forget on node, a blocking accept loop on the compiled backends.
  // With secure, serves HTTPS from the PEM cert/key, the same three arguments `start` takes: the two entry points
  // differ in whether they hold the process, not in what they can serve.
  serve: (
    port: number,
    host: string,
    handler: Handler,
    secure: boolean,
    certificate: string,
    key: string,
  ): void => {
    void server.start(port, host, handler, secure, certificate, key)
  },
}
