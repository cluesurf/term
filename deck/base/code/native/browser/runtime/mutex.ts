// Minimal one-shot async gate shim for browser channel and mutex suspension.
// FIFO queues, lock flags, and close state run in pure Term (`native/shared/{channel,mutex}.term`).
type AsyncGate = { promise: Promise<void>; wake: () => void }

const mutex = {
  makeGate: (): AsyncGate => {
    let wake = (): void => {}
    const promise = new Promise<void>(resolve => {
      wake = resolve
    })
    return { promise, wake }
  },
  waitGate: (gate: AsyncGate): Promise<void> => gate.promise,
  wakeGate: (gate: AsyncGate): boolean => {
    gate.wake()
    return true
  },
}
