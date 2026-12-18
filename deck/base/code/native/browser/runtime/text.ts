// Runtime text helpers for browser. Reached only through the public text API.
const text = {
  codePointCount: (input: string): number => {
    const units = input.length
    let count = 0
    for (let index = 0; index < units; index++) {
      const code = input.charCodeAt(index)
      if (code >= 0xd800 && code <= 0xdbff && index + 1 < units) {
        const next = input.charCodeAt(index + 1)
        if (next >= 0xdc00 && next <= 0xdfff) {
          index++
        }
      }
      count++
    }
    return count
  },

  formatNumber: (
    value: number,
    language: string,
    fewest: number,
    most: number,
  ): string => {
    const options: Intl.NumberFormatOptions & { roundingMode?: string } = {
      minimumFractionDigits: fewest,
      maximumFractionDigits: most,
      roundingMode: 'halfEven',
    }
    return new Intl.NumberFormat(language, options).format(value)
  },

  formatCurrency: (
    value: number,
    currency: string,
    language: string,
  ): string => {
    const options: Intl.NumberFormatOptions & { roundingMode?: string } = {
      style: 'currency',
      currency,
      roundingMode: 'halfEven',
    }
    return new Intl.NumberFormat(language, options).format(value)
  },

  upperCaseIn: (value: string, language: string): string =>
    value.toLocaleUpperCase(language),

  lowerCaseIn: (value: string, language: string): string =>
    value.toLocaleLowerCase(language),
}
