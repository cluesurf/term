export type NormalForm =
  | { form: "nfc" }
  | { form: "nfd" }
  | { form: "nfkc" }
  | { form: "nfkd" }

export function normalize(value: string, form: NormalForm): string {
  if (form.form === "nfc") {
    return value.normalize("NFC")
  } else if (form.form === "nfd") {
    return value.normalize("NFD")
  } else if (form.form === "nfkc") {
    return value.normalize("NFKC")
  } else {
    return value.normalize("NFKD")
  }
}

export function fromRunes(runes: number[]): string {
  let result: string = ""
  for (const code of runes) {
    result = `${result}${String.fromCodePoint((code) >= 0xD800 && (code) <= 0xDFFF ? 0xFFFD : code)}`
  }
  return result
}
