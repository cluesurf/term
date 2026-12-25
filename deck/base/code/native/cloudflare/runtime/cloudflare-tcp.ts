// minimal-shim-ok: Cloudflare Workers cloudflare:sockets connect and startTls runtime binding
// Reached only through `@fate/base/native/cloudflare/tcp`.
import { connect as cfConnect } from 'cloudflare:sockets'

type CloudflareSocket = {
  readable: ReadableStream<Uint8Array>
  writable: WritableStream<Uint8Array>
  close: () => Promise<void>
  startTls?: () => CloudflareSocket
}

type CloudflareTcpHandle = {
  socket: CloudflareSocket
  reader: ReadableStreamDefaultReader<Uint8Array> | null
  writer: WritableStreamDefaultWriter<Uint8Array> | null
}

const textEncoder = new TextEncoder()
const textDecoder = new TextDecoder()

const wrapSocket = (socket: CloudflareSocket): CloudflareTcpHandle => ({
  socket,
  reader: null,
  writer: null,
})

const cloudflareTcp = {
  connect: async (
    host: string,
    port: number,
    secure: boolean,
  ): Promise<CloudflareTcpHandle> => {
    const socket = cfConnect(
      { hostname: host, port },
      { secureTransport: secure ? 'on' : 'starttls' },
    ) as unknown as CloudflareSocket
    return wrapSocket(socket)
  },

  startTls: async (handle: CloudflareTcpHandle): Promise<CloudflareTcpHandle> => {
    handle.reader?.releaseLock()
    handle.writer?.releaseLock()
    handle.reader = null
    handle.writer = null
    if (typeof handle.socket.startTls !== 'function') {
      throw new Error('cloudflare:sockets startTls is unavailable on this socket')
    }
    return wrapSocket(handle.socket.startTls())
  },

  read: async (handle: CloudflareTcpHandle): Promise<string> => {
    if (handle.reader === null) {
      handle.reader = handle.socket.readable.getReader()
    }
    const chunk = await handle.reader.read()
    if (chunk.done || chunk.value === undefined) {
      return ''
    }
    return textDecoder.decode(chunk.value, { stream: true })
  },

  write: async (handle: CloudflareTcpHandle, data: string): Promise<number> => {
    if (handle.writer === null) {
      handle.writer = handle.socket.writable.getWriter()
    }
    const encoded = textEncoder.encode(data)
    await handle.writer.write(encoded)
    return encoded.byteLength
  },

  close: async (handle: CloudflareTcpHandle): Promise<void> => {
    try {
      handle.reader?.releaseLock()
    } catch {
      // reader already released
    }
    try {
      handle.writer?.releaseLock()
    } catch {
      // writer already released
    }
    handle.reader = null
    handle.writer = null
    await handle.socket.close()
  },
}
