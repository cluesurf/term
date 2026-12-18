// Atomic integer runtime over Atomics on a BigInt64Array, so the cell holds the same 64-bit integer as Rust's
// AtomicI64, Swift's and Kotlin's. Number-typed operations enforce JavaScript exact safe-integer bounds
// ([-2^53 + 1, 2^53 - 1]) pre-mutation via atomic compare-exchange so BigInt64Array -> Number conversion can never
// silently collide; lossless 64-bit signed integer operations (`*I64`) expose the full [-2^63, 2^63 - 1] range as
// exact decimal strings. Shared with a worker when SharedArrayBuffer exists; a page without cross-origin isolation
// gets a plain buffer, which is enough on one thread. Reached only through the public atomic API.
const atomic = (() => {
  const MIN_SAFE = BigInt(Number.MIN_SAFE_INTEGER)
  const MAX_SAFE = BigInt(Number.MAX_SAFE_INTEGER)
  const MIN_I64 = -(1n << 63n)
  const MAX_I64 = (1n << 63n) - 1n

  const allocateCell = (initial: bigint): BigInt64Array => {
    const buffer =
      typeof SharedArrayBuffer === 'function'
        ? new SharedArrayBuffer(8)
        : new ArrayBuffer(8)
    const cell = new BigInt64Array(buffer)
    Atomics.store(cell, 0, initial)
    return cell
  }

  const requireSafeNumber = (value: number, label: string): bigint => {
    if (!Number.isSafeInteger(value)) {
      throw new RangeError(
        (value < 0 ? 'shortage' : 'excess') +
          ': atomic ' +
          label +
          ' ' +
          String(value) +
          ' is outside safe integer bounds',
      )
    }
    return BigInt(value)
  }

  const requireSafeBigInt = (value: bigint, label: string): number => {
    if (value < MIN_SAFE || value > MAX_SAFE) {
      throw new RangeError(
        (value > MAX_SAFE ? 'excess' : 'shortage') +
          ': atomic ' +
          label +
          ' ' +
          value.toString() +
          ' is outside safe integer bounds',
      )
    }
    return Number(value)
  }

  const parseI64 = (text: string, label: string): bigint => {
    if (!/^-?[0-9]+$/.test(text)) {
      throw new RangeError('defect: invalid 64-bit integer for atomic ' + label + ': ' + text)
    }
    const parsed = BigInt(text)
    if (parsed < MIN_I64 || parsed > MAX_I64) {
      throw new RangeError(
        (parsed > MAX_I64 ? 'excess' : 'shortage') +
          ': atomic i64 ' +
          label +
          ' ' +
          text +
          ' is out of 64-bit signed integer bounds',
      )
    }
    return parsed
  }

  return {
    make: (initial: number): BigInt64Array =>
      allocateCell(requireSafeNumber(initial, 'initial')),

    load: (cell: BigInt64Array): number =>
      requireSafeBigInt(Atomics.load(cell, 0), 'load'),

    store: (cell: BigInt64Array, value: number): void => {
      Atomics.store(cell, 0, requireSafeNumber(value, 'store'))
    },

    increase: (cell: BigInt64Array, delta: number): number => {
      const step = requireSafeNumber(delta, 'delta')
      while (true) {
        const current = Atomics.load(cell, 0)
        const next = current + step
        if (next < MIN_SAFE || next > MAX_SAFE) {
          throw new RangeError(
            next > MAX_SAFE
              ? 'excess: atomic number past 9007199254740991'
              : 'shortage: atomic number past -9007199254740991',
          )
        }
        if (Atomics.compareExchange(cell, 0, current, next) === current) {
          return Number(next)
        }
      }
    },

    compareExchange: (cell: BigInt64Array, expected: number, desired: number): boolean => {
      const expectedValue = requireSafeNumber(expected, 'expected')
      const desiredValue = requireSafeNumber(desired, 'desired')
      return Atomics.compareExchange(cell, 0, expectedValue, desiredValue) === expectedValue
    },

    swap: (cell: BigInt64Array, value: number): number => {
      const nextValue = requireSafeNumber(value, 'swap')
      return Number(Atomics.exchange(cell, 0, nextValue))
    },

    cas: (cell: BigInt64Array, expected: number, desired: number): number => {
      const expectedValue = requireSafeNumber(expected, 'compare-exchange')
      const desiredValue = requireSafeNumber(desired, 'compare-exchange')
      return Number(Atomics.compareExchange(cell, 0, expectedValue, desiredValue))
    },

    makeI64: (initial: string): BigInt64Array =>
      allocateCell(parseI64(initial, 'initial')),

    makeI64FromNumber: (initial: number): BigInt64Array =>
      allocateCell(requireSafeNumber(initial, 'initial')),

    loadI64: (cell: BigInt64Array): string =>
      Atomics.load(cell, 0).toString(),

    storeI64: (cell: BigInt64Array, value: string): void => {
      Atomics.store(cell, 0, parseI64(value, 'store'))
    },

    increaseI64: (cell: BigInt64Array, delta: string): string => {
      const step = parseI64(delta, 'delta')
      while (true) {
        const current = Atomics.load(cell, 0)
        const next = current + step
        if (next < MIN_I64 || next > MAX_I64) {
          throw new RangeError(
            next > MAX_I64
              ? 'excess: atomic i64 past 9223372036854775807'
              : 'shortage: atomic i64 past -9223372036854775808',
          )
        }
        if (Atomics.compareExchange(cell, 0, current, next) === current) {
          return next.toString()
        }
      }
    },

    compareExchangeI64: (cell: BigInt64Array, expected: string, desired: string): boolean => {
      const expectedValue = parseI64(expected, 'expected')
      const desiredValue = parseI64(desired, 'desired')
      return Atomics.compareExchange(cell, 0, expectedValue, desiredValue) === expectedValue
    },
  }
})()
