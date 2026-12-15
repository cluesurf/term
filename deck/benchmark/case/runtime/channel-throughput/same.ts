// Producer/consumer message-passing benchmark across unbounded and bounded channels.
// Mirrors deck/benchmark/case/runtime/channel-throughput/term.term with O(1) head-index FIFO queues.

const MODULUS = 1000000007
const VALUE_MODULUS = 1000003

class RingQueue<T> {
  private items: (T | undefined)[] = []
  private head = 0

  push(item: T): void {
    this.items.push(item)
  }

  shift(): T | undefined {
    if (this.head >= this.items.length) {
      return undefined
    }
    const item = this.items[this.head]
    this.items[this.head] = undefined
    this.head++
    if (this.head === this.items.length) {
      this.items.length = 0
      this.head = 0
    } else if (this.head >= 1024 && this.head * 2 >= this.items.length) {
      this.items = this.items.slice(this.head)
      this.head = 0
    }
    return item
  }

  get size(): number {
    return this.items.length - this.head
  }
}

type Delivery<T> = { ok: true; value: T } | { ok: false }

class AsyncChannel<T> {
  private queue = new RingQueue<T>()
  private waiters = new RingQueue<(delivery: Delivery<T>) => void>()
  private closed = false

  async send(item: T): Promise<void> {
    if (this.closed) {
      throw new Error('channel-closed')
    }
    const waiter = this.waiters.shift()
    if (waiter) {
      waiter({ ok: true, value: item })
    } else {
      this.queue.push(item)
    }
  }

  receiveMaybe(): Promise<Delivery<T>> {
    if (this.queue.size > 0) {
      const value = this.queue.shift() as T
      return Promise.resolve({ ok: true, value })
    }
    if (this.closed) {
      return Promise.resolve({ ok: false })
    }
    return new Promise<Delivery<T>>((resolve) => {
      this.waiters.push(resolve)
    })
  }

  close(): void {
    if (this.closed) {
      return
    }
    this.closed = true
    while (this.waiters.size > 0) {
      const waiter = this.waiters.shift()!
      waiter({ ok: false })
    }
  }
}

class BoundedAsyncChannel<T> {
  private items = new AsyncChannel<T>()
  private permits = new AsyncChannel<boolean>()

  constructor(capacity: number) {
    for (let index = 0; index < capacity; index++) {
      void this.permits.send(true)
    }
  }

  async send(item: T): Promise<void> {
    const permit = await this.permits.receiveMaybe()
    if (!permit.ok) {
      throw new Error('channel-closed')
    }
    await this.items.send(item)
  }

  async receiveMaybe(): Promise<Delivery<T>> {
    const delivery = await this.items.receiveMaybe()
    if (delivery.ok) {
      void this.permits.send(true)
    }
    return delivery
  }

  close(): void {
    this.items.close()
    this.permits.close()
  }
}

async function run(size: number): Promise<string> {
  const unbounded = new AsyncChannel<number>()

  const unboundedProducer = (async (): Promise<number> => {
    for (let index = 0; index < size; index++) {
      const payload = (index * 17 + 3) % VALUE_MODULUS
      await unbounded.send(payload)
    }
    unbounded.close()
    return size
  })()

  let unboundedCount = 0
  let unboundedHash = 0
  while (true) {
    const delivery = await unbounded.receiveMaybe()
    if (!delivery.ok) {
      break
    }
    unboundedCount++
    unboundedHash = (unboundedHash * 131 + delivery.value) % MODULUS
  }

  const unboundedSent = await unboundedProducer

  const bounded = new BoundedAsyncChannel<number>(64)

  const boundedProducer = (async (): Promise<number> => {
    for (let index = 0; index < size; index++) {
      const payload = (index * 29 + 11) % VALUE_MODULUS
      await bounded.send(payload)
    }
    bounded.close()
    return size
  })()

  let boundedCount = 0
  let boundedHash = 0
  while (true) {
    const delivery = await bounded.receiveMaybe()
    if (!delivery.ok) {
      break
    }
    boundedCount++
    boundedHash = (boundedHash * 131 + delivery.value) % MODULUS
  }

  const boundedSent = await boundedProducer
  const totalSent = unboundedSent + boundedSent

  return `${totalSent}:${unboundedCount}:${unboundedHash}:${boundedCount}:${boundedHash}`
}

const size = Number(process.argv[2] ?? 20000)
run(size).then((result) => console.log(result))
