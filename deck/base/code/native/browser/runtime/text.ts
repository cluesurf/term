// Minimal browser locale text formatting and casing shim.
// Code-point counting runs in pure Term (`@fate/base/text/unicode`).
const text = {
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
