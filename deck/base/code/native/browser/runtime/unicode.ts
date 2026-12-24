// Thin browser Unicode normalization shim for `@fate/base/text/unicode`.
// Rune counting, byte counting, and scalar codecs run in pure Term.
const unicode = {
  toNfc: (value: string): string => value.normalize('NFC'),
  toNfd: (value: string): string => value.normalize('NFD'),
  toNfkc: (value: string): string => value.normalize('NFKC'),
  toNfkd: (value: string): string => value.normalize('NFKD'),
}
