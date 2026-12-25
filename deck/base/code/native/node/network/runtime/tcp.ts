// TCP runtime over node:net (plain) and node:tls (secure). Total functions wrapping the platform socket: connect /
// listen / accept / read / write / close. Each returns a promise, so the public async TCP API awaits it. The opaque
// handle a seed `connection` / `listener` holds is the raw node Socket / Server. Reached only through the public TCP API.
import {
  createConnection as tcpCreateConnection,
  createServer as tcpCreateServer,
  type Socket,
  type Server,
} from 'node:net'
import {
  connect as tlsConnect,
  createServer as tlsCreateServer,
} from 'node:tls'

// each listening server's connections not yet accepted, and the accepts still waiting for one
const queues = new WeakMap<
  Server,
  { waiting: Socket[]; takers: ((socket: Socket) => void)[] }
>()

const tcp = {
  connect: (
    host: string,
    port: number,
    secure: boolean,
  ): Promise<Socket> =>
    new Promise((ok, fail) => {
      const socket = secure
        ? tlsConnect({ host, port }, () => ok(socket))
        : tcpCreateConnection(port, host, () => ok(socket))
      socket.on('error', fail)
    }),

  listen: (
    port: number,
    host: string,
    secure: boolean,
    certificate?: string,
    key?: string,
  ): Promise<Server> =>
    new Promise((ok, fail) => {
      if (secure && (!certificate?.trim() || !key?.trim())) {
        fail(new Error('listen tls: certificate and key are required when secure is true'))
        return
      }
      const server = secure
        ? tlsCreateServer({ cert: certificate, key })
        : tcpCreateServer()
      server.on('error', fail)
      // Queue incoming connections before accept() is called so early arrivals are not lost.
      const waiting: Socket[] = []
      const takers: ((socket: Socket) => void)[] = []
      server.on(secure ? 'secureConnection' : 'connection', socket => {
        // Absorb peer resets so an unhandled socket error never terminates the process.
        socket.on('error', () => undefined)
        const taker = takers.shift()

        if (taker) {
          taker(socket as Socket)
        } else {
          waiting.push(socket as Socket)
        }
      })
      queues.set(server, { waiting, takers })
      server.listen(port, host, () => ok(server))
    }),

  accept: (server: Server): Promise<Socket> =>
    new Promise(ok => {
      const queue = queues.get(server)
      const ready = queue?.waiting.shift()

      if (ready) {
        ok(ready)
      } else if (queue) {
        queue.takers.push(ok)
      } else {
        server.once('connection', socket => ok(socket as Socket))
      }
    }),

  read: (socket: Socket): Promise<string> =>
    new Promise(ok => {
      const onData = (chunk: Buffer) => {
        socket.off('end', onEnd)
        socket.off('close', onEnd)
        ok(chunk.toString('utf8'))
      }
      // the end of the stream, or a connection reset or closed before it (no 'end' follows an error)
      const onEnd = () => {
        socket.off('data', onData)
        socket.off('end', onEnd)
        socket.off('close', onEnd)
        ok('')
      }
      if (socket.destroyed) {
        ok('')
        return
      }
      socket.once('data', onData)
      socket.once('end', onEnd)
      socket.once('close', onEnd)
    }),

  write: (socket: Socket, data: string): Promise<number> =>
    new Promise(ok =>
      socket.write(data, () => ok(Buffer.byteLength(data))),
    ),

  close: (socket: Socket): Promise<void> =>
    new Promise(ok => socket.end(() => ok())),

  // stop listening and release the port, then answer: connections already made carry on, as on the other backends.
  // Waiting for node's close callback waited for every open connection to end, so a listener with a client that never
  // hung up never answered
  closeServer: (server: Server): Promise<void> =>
    new Promise(ok => {
      server.close()
      setImmediate(ok)
    }),

  boundPort: (server: Server): number => {
    const bound = server.address()
    return typeof bound === 'object' && bound !== null ? bound.port : 0
  },
}
