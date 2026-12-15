// Non-ASCII Unicode rune counting, sequential scanning, slicing, and case/search benchmark.
// Mirrors deck/benchmark/case/runtime/unicode-scan/term.term using Unicode scalar semantics.

const MODULUS = 1000000007

function buildMultilingualDocument(count: number): string {
  const parts: string[] = []
  const baseSegment = 'Café नमस्ते བཀྲ་ཤིས 日本語 Αλφα 𝄞🚀 '

  for (let index = 0; index < count; index++) {
    parts.push(baseSegment)
    if (index % 5 === 0) {
      parts.push('ΩMEGA ')
    } else {
      parts.push('delta ')
    }
  }

  return parts.join('')
}

function toScalarOffsets(text: string): { codes: number[]; offsets: number[] } {
  const codes: number[] = []
  const offsets: number[] = []
  let unitIndex = 0
  while (unitIndex < text.length) {
    offsets.push(unitIndex)
    const code = text.codePointAt(unitIndex)!
    codes.push(code)
    unitIndex += code > 0xffff ? 2 : 1
  }
  offsets.push(text.length)
  return { codes, offsets }
}

function countRunes(text: string): number {
  let count = 0
  for (let unitIndex = 0; unitIndex < text.length; unitIndex++) {
    const code = text.charCodeAt(unitIndex)
    if (code >= 0xd800 && code <= 0xdbff && unitIndex + 1 < text.length) {
      const next = text.charCodeAt(unitIndex + 1)
      if (next >= 0xdc00 && next <= 0xdfff) {
        unitIndex++
      }
    }
    count++
  }
  return count
}

function countSearchMatches(
  source: string,
  offsets: number[],
  pattern: string,
): number {
  const unitToRune = new Map<number, number>()
  for (let runeIndex = 0; runeIndex < offsets.length; runeIndex++) {
    unitToRune.set(offsets[runeIndex], runeIndex)
  }

  const stepRunes = countRunes(pattern)
  let runePosition = 0
  let total = 0

  while (runePosition < offsets.length - 1) {
    const unitStart = offsets[runePosition]
    const foundUnit = source.indexOf(pattern, unitStart)
    if (foundUnit < 0) {
      return total
    }
    const foundRune = unitToRune.get(foundUnit)!
    total = (total + foundRune + 1) % MODULUS
    runePosition = foundRune + stepRunes
  }

  return total
}

function run(size: number): string {
  const document = buildMultilingualDocument(size)
  const { codes, offsets } = toScalarOffsets(document)
  const totalRunes = codes.length
  let scanHash = 0
  let nonAsciiCount = 0
  let astralCount = 0

  for (let index = 0; index < totalRunes; index++) {
    const code = codes[index]
    scanHash = (scanHash * 131 + code) % MODULUS
    if (code > 127) {
      nonAsciiCount++
    }
    if (code > 65535) {
      astralCount++
    }
  }

  let sliceHash = 0
  for (let slicePosition = 0; slicePosition + 24 <= totalRunes; slicePosition += 64) {
    const piece = document.slice(offsets[slicePosition], offsets[slicePosition + 24])
    const lowered = piece.toLowerCase()
    const uppered = piece.toUpperCase()
    const firstLower = lowered.codePointAt(0)!
    const firstUpper = uppered.codePointAt(0)!
    const pieceRunes = countRunes(lowered) + countRunes(uppered)
    const combined = firstLower + firstUpper + pieceRunes
    sliceHash = (sliceHash * 131 + combined) % MODULUS
  }

  const devanagariSum = countSearchMatches(document, offsets, 'नमस्ते')
  const astralSum = countSearchMatches(document, offsets, '𝄞🚀')
  const omegaSum = countSearchMatches(document, offsets, 'ΩMEGA')
  const searchSum = (devanagariSum + astralSum + omegaSum) % MODULUS

  return `${totalRunes}:${nonAsciiCount}:${astralCount}:${scanHash}:${sliceHash}:${searchSum}`
}

const size = Number(process.argv[2] ?? 800)
console.log(run(size))
