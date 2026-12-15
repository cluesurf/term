import { listGet, listIsEmpty, listPop, listPush } from "../../../base/code/list"
import { reportRaise } from "../report"

import {
  __termCaught,
  __termInt,
  __TermStop,
  __termIntStop,
  __termShare,
} from "../../../runtime"

export interface Signal<T = any> {
  value: T
  observers: Effect[]
}

export interface Effect {
  run: () => void
  live: boolean
  queued: boolean
  id: number
}

export interface Owner {
  effects: Effect[]
  cleanups: (() => void)[]
}

export const running: Effect[] = ([] as Effect[])

export const owners: Owner[] = ([] as Owner[])

export interface ReactFlags {
  batching: boolean
  paused: boolean
  queue: Effect[]
  nextId: number
}

export const flags: ReactFlags = __termShare({
  batching: false,
  paused: false,
  queue: ([] as Effect[]),
  nextId: 0,
})

export function makeSignal<T>(value: T): Signal<T> {
  return __termShare({ value: value, observers: ([] as Effect[]) })
}

export function readSignal<T>(self: Signal<T>): T {
  track(self)
  return self.value
}

export function writeSignal<T>(self: Signal<T>, value: T): void {
  self.value = value
  const subscribers: Effect[] = self.observers
  self.observers = ([] as Effect[])
  if (flags.batching) {
    queueEffects(subscribers)
  } else {
    flags.batching = true
    queueEffects(subscribers)
    flushEffects()
    flags.batching = false
  }
}

export function queueEffects(effects: Effect[]): void {
  for (const observer of effects) {
    if (observer.queued) {
      const skip: number = 0
    } else {
      observer.queued = true
      flags.queue.push(observer)
    }
  }
}

export function flushEffects(): void {
  let at: number = 0
  while (at < flags.queue.length) {
    const effect: Effect = listGet(flags.queue, at)
    effect.queued = false
    runEffect(effect)
    at = at + 1
  }
  flags.queue = ([] as Effect[])
}

export function makeEffect(run: () => void): Effect {
  const own: Effect = __termShare({ run: run, live: true, queued: false, id: flags.nextId })
  flags.nextId = __termInt(flags.nextId + 1)
  if (listIsEmpty(owners)) {
    const skip: number = 0
  } else {
    const top: Owner = listGet(owners, __termInt(owners.length - 1))
    top.effects.push(own)
  }
  runEffect(own)
  return own
}

export function onCleanup(run: () => void): void {
  if (listIsEmpty(owners)) {
    const skip: number = 0
  } else {
    const top: Owner = listGet(owners, __termInt(owners.length - 1))
    top.cleanups.push(run)
  }
}

export function runEffect(effect: Effect): void {
  if (effect.live) {
    const wasPaused: boolean = flags.paused
    flags.paused = false
    running.push(effect)
    try {
      effect.run()
    } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
      reportRaise("effect", problem)
    }
    listPop(running)
    flags.paused = wasPaused
  } else {
    const skip: number = 0
  }
}

export function openScope(): Owner {
  const own: Owner = __termShare({ effects: ([] as Effect[]), cleanups: ([] as () => void[]) })
  owners.push(own)
  return own
}

export function closeScope(): void {
  listPop(owners)
}

export function disposeScope(scope: Owner): void {
  for (const member of scope.effects) {
    member.live = false
  }
  for (const run of scope.cleanups) {
    try {
      run()
    } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
      reportRaise("cleanup", problem)
    }
  }
}

export function makeMemo<T>(compute: () => T, fallback: T): Signal<T> {
  const held: Signal<T> = makeSignal(fallback)
  makeEffect(() => {
  let next: T = fallback
  try {
    next = compute()
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    reportRaise("make-memo/compute", problem)
  }
  writeSignal(held, next)
})
  return held
}

export function makeRoot(body: () => void): Owner {
  const own: Owner = openScope()
  body()
  closeScope()
  return own
}

export function track<T>(signal: Signal<T>): void {
  if (flags.paused) {
    const skip: number = 0
  } else {
    if (listIsEmpty(running)) {
      const skip: number = 0
    } else {
      const __n0 = running.length - 1; if (
        !(__n0 <= 9007199254740991 && __n0 >= -9007199254740991)
      ) __termIntStop(__n0); const index: number = __n0
      const current: Effect = listGet(running, index)
      let known: boolean = false
      for (const observer of signal.observers) {
        if (observer.id === current.id) {
          known = true
        }
      }
      if (known) {
        const skip: number = 0
      } else {
        signal.observers.push(current)
      }
    }
  }
}

export function batch(body: () => void): void {
  if (flags.batching) {
    body()
  } else {
    flags.batching = true
    body()
    flushEffects()
    flags.batching = false
  }
}

export function untrack<T>(body: () => T): T {
  const wasPaused: boolean = flags.paused
  flags.paused = true
  const result: T = body()
  flags.paused = wasPaused
  return result
}

export function onMount(body: () => void): void {
  const wasPaused: boolean = flags.paused
  flags.paused = true
  body()
  flags.paused = wasPaused
}
