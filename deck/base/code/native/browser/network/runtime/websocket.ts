// WebSocket client runtime for browser environments over globalThis.WebSocket.
// Uses O(1) head-index ring queues with slot clearing for both incoming frames
// and waiting receivers so send-then-receive is race-free with zero O(n) shift().
// Reached only through the public @term/base/network/websocket API.
type WebSocketFrame = { kind: string; data: string }
type WebSocketWaiter = (frame: WebSocketFrame) => void
type WebSocketHandle = {
  socket: WebSocket
  queue: (WebSocketFrame | undefined)[]
  queueHead: number
  waiters: (WebSocketWaiter | undefined)[]
  waiterHead: number
  closed: boolean
}

function dequeueFrame(handle: WebSocketHandle): WebSocketFrame | undefined {
  if (handle.queueHead >= handle.queue.length) {
    return undefined
  }
  const frame = handle.queue[handle.queueHead]
  handle.queue[handle.queueHead] = undefined
  handle.queueHead += 1
  if (handle.queueHead >= handle.queue.length) {
    handle.queue.length = 0
    handle.queueHead = 0
  } else if (handle.queueHead >= 64 && handle.queueHead * 2 >= handle.queue.length) {
    handle.queue = handle.queue.slice(handle.queueHead)
    handle.queueHead = 0
  }
  return frame
}

function dequeueWaiter(handle: WebSocketHandle): WebSocketWaiter | undefined {
  if (handle.waiterHead >= handle.waiters.length) {
    return undefined
  }
  const waiter = handle.waiters[handle.waiterHead]
  handle.waiters[handle.waiterHead] = undefined
  handle.waiterHead += 1
  if (handle.waiterHead >= handle.waiters.length) {
    handle.waiters.length = 0
    handle.waiterHead = 0
  } else if (handle.waiterHead >= 64 && handle.waiterHead * 2 >= handle.waiters.length) {
    handle.waiters = handle.waiters.slice(handle.waiterHead)
    handle.waiterHead = 0
  }
  return waiter
}

const websocket = {
  connect: (url: string): Promise<WebSocketHandle> =>
    new Promise((ok, fail) => {
      const socket = new globalThis.WebSocket(url)
      const handle: WebSocketHandle = {
        socket,
        queue: [],
        queueHead: 0,
        waiters: [],
        waiterHead: 0,
        closed: false,
      }
      let opened = false
      const deliver = (frame: WebSocketFrame) => {
        const waiter = dequeueWaiter(handle)
        if (waiter) {
          waiter(frame)
        } else {
          handle.queue.push(frame)
        }
      }
      socket.addEventListener('message', event => {
        const raw = event.data
        if (typeof raw === 'string') {
          deliver({ kind: 'text', data: raw })
          return
        }
        if (typeof Blob !== 'undefined' && raw instanceof Blob) {
          raw.text().then(text => deliver({ kind: 'text', data: text }))
          return
        }
        if (raw instanceof ArrayBuffer) {
          deliver({ kind: 'text', data: new TextDecoder('utf-8').decode(new Uint8Array(raw)) })
          return
        }
        deliver({ kind: 'text', data: String(raw) })
      })
      socket.addEventListener('close', () => {
        handle.closed = true
        deliver({ kind: 'close', data: '' })
      })
      socket.addEventListener('open', () => {
        opened = true
        ok(handle)
      })
      socket.addEventListener('error', () => {
        if (!opened) {
          fail(new Error('websocket connect failed'))
        }
      })
    }),

  send: (handle: WebSocketHandle, data: string): Promise<void> => {
    handle.socket.send(data)
    return Promise.resolve()
  },

  receive: (handle: WebSocketHandle): Promise<WebSocketFrame> =>
    new Promise(ok => {
      const frame = dequeueFrame(handle)
      if (frame) {
        ok(frame)
        return
      }
      if (handle.closed) {
        ok({ kind: 'close', data: '' })
        return
      }
      handle.waiters.push(ok)
    }),

  close: (handle: WebSocketHandle): Promise<void> => {
    handle.closed = true
    handle.socket.close()
    return Promise.resolve()
  },
}
