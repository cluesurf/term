// Integer math over Node.js with exact integer truncation and negative-exponent
// parity across all backends. Reached only through the public math API.
const imath = (() => {
  const truncateInteger = (value: number): number => {
    if (!Number.isFinite(value)) {
      return 0
    }
    return Math.trunc(value) || 0
  }

  return {
    abs: (value: number): number => Math.abs(value),

    min: (a: number, b: number): number => Math.min(a, b),

    max: (a: number, b: number): number => Math.max(a, b),

    pow: (base: number, exponent: number): number => {
      if (exponent < 0) {
        if (base === 1) {
          return 1
        }
        if (base === -1) {
          return exponent % 2 === 0 ? 1 : -1
        }
        if (base === 0) {
          throw new Error('defect: zero to a negative power')
        }
        return 0
      }
      const result = Math.pow(base, exponent)
      if (!Number.isSafeInteger(result)) {
        throw new Error('excess: a number past 2 to the 53')
      }
      return result || 0
    },

    signum: (value: number): number => Math.sign(value),

    sqrt: (value: number): number => {
      if (value < 0) {
        return 0
      }
      return truncateInteger(Math.sqrt(value))
    },

    log: (value: number): number => {
      if (value <= 0) {
        return 0
      }
      return truncateInteger(Math.log(value))
    },

    sin: (value: number): number => truncateInteger(Math.sin(value)),
  }
})()
