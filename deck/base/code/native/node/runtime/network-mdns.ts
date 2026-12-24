// Node Multicast DNS (RFC 6762) transport runtime using `node:dgram` UDP
// multicast on 224.0.0.251:5353. Reached only through
// `@fate/base/network/mdns`.
import * as networkMdnsDgram from 'node:dgram'

const networkMdns = {
  query: async (
    wirePacket: Uint8Array,
    timeoutMilliseconds: number,
  ): Promise<Array<Uint8Array>> => {
    const responses: Array<Uint8Array> = []
    return await new Promise<Array<Uint8Array>>(resolve => {
      const socket = networkMdnsDgram.createSocket({
        type: 'udp4',
        reuseAddr: true,
      })
      let finished = false
      const finish = (): void => {
        if (finished) {
          return
        }
        finished = true
        try {
          socket.close()
        } catch {
          // ignore close errors
        }
        resolve(responses)
      }
      const timer = setTimeout(
        finish,
        Math.max(50, Math.trunc(timeoutMilliseconds)),
      )
      socket.on('error', () => {
        clearTimeout(timer)
        finish()
      })
      socket.on('message', (message: Buffer) => {
        responses.push(new Uint8Array(message))
      })
      socket.bind(0, () => {
        try {
          socket.addMembership('224.0.0.251')
        } catch {
          // multicast membership may fail on restricted interfaces
        }
        socket.send(
          wirePacket,
          0,
          wirePacket.length,
          5353,
          '224.0.0.251',
          (problem: Error | null) => {
            if (problem) {
              clearTimeout(timer)
              finish()
            }
          },
        )
      })
    })
  },

  advertise: async (wirePacket: Uint8Array): Promise<boolean> =>
    await new Promise<boolean>(resolve => {
      const socket = networkMdnsDgram.createSocket({
        type: 'udp4',
        reuseAddr: true,
      })
      socket.on('error', () => {
        try {
          socket.close()
        } catch {
          // ignore close errors
        }
        resolve(false)
      })
      socket.bind(0, () => {
        socket.send(
          wirePacket,
          0,
          wirePacket.length,
          5353,
          '224.0.0.251',
          (problem: Error | null) => {
            try {
              socket.close()
            } catch {
              // ignore close errors
            }
            resolve(!problem)
          },
        )
      })
    }),
}
