// Base-10 decimal text parsing and formatting helpers over the browser.
const decimal = {
  mantissa: (value: string): string => value.replace('.', ''),

  scale: (value: string): number => (value.split('.')[1] ?? '').length,

  format: (digits: string, scale: number): string => {
    if (scale <= 0) {
      return digits
    }
    const negative = digits.charAt(0) === '-'
    const padded = (negative ? digits.slice(1) : digits).padStart(
      scale + 1,
      '0',
    )
    const split = padded.length - scale
    const formatted = `${padded.slice(0, split)}.${padded.slice(split)}`
    return negative ? `-${formatted}` : formatted
  },
}
