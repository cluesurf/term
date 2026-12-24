// Cloudflare Workers Queues runtime shim (`Queue` producer and `Message` consumer).
// Reached only through `@fate/base/native/cloudflare/queue`.
const cloudflareQueue = {
  sendMessage: async (
    dock: unknown,
    body: string,
    contentType: string,
    delaySeconds: number,
  ): Promise<void> => {
    const producer = dock as {
      send(
        payload: string,
        options?: Record<string, unknown>,
      ): Promise<void>
    }
    const options: Record<string, unknown> = {}
    if (contentType.length > 0) {
      options.contentType = contentType
    }
    if (delaySeconds > 0) {
      options.delaySeconds = delaySeconds
    }
    if (Object.keys(options).length > 0) {
      await producer.send(body, options)
    } else {
      await producer.send(body)
    }
  },

  sendBatch: async (
    dock: unknown,
    bodies: Array<string>,
    contentType: string,
  ): Promise<void> => {
    const producer = dock as {
      sendBatch(
        messages: Array<{ body: string; contentType?: string }>,
      ): Promise<void>
    }
    const batch = bodies.map(body =>
      contentType.length > 0 ? { body, contentType } : { body },
    )
    await producer.sendBatch(batch)
  },

  acknowledgeMessage: (dock: unknown): void => {
    const message = dock as { ack(): void }
    message.ack()
  },

  retryMessage: (dock: unknown, delaySeconds: number): void => {
    const message = dock as {
      retry(options?: { delaySeconds: number }): void
    }
    if (delaySeconds > 0) {
      message.retry({ delaySeconds })
    } else {
      message.retry()
    }
  },

  messageId: (raw: unknown): string => {
    const message = raw as { id?: string } | null | undefined
    return String(message?.id ?? '')
  },

  messageBody: (raw: unknown): string => {
    const message = raw as { body?: unknown } | null | undefined
    return typeof message?.body === 'string'
      ? message.body
      : JSON.stringify(message?.body ?? '')
  },

  messageAttempts: (raw: unknown): number => {
    const message = raw as { attempts?: number } | null | undefined
    return Number(message?.attempts ?? 1)
  },
}
