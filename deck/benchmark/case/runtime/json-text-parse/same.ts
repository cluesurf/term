// Structured JSON document generation, recursive-descent parsing, and field aggregation.
// Mirrors deck/benchmark/case/runtime/json-text-parse/term.term with identical algorithmic work
// and deterministic checksum output.

const MODULUS = 1000000007

interface ParserState {
  source: string
  position: number
  total: number
  objectCount: number
  fieldCount: number
  trueCount: number
}

function buildJsonDocument(count: number): string {
  const parts: string[] = ['[']

  for (let index = 0; index < count; index++) {
    if (index > 0) {
      parts.push(',')
    }

    const score = (index * 37 + 13) % 1000
    const weight = (index * 19 + 7) % 500
    const flagFirst = (index * 3 + 1) % 97
    const flagSecond = (index * 5 + 2) % 89
    const flagThird = (index * 7 + 3) % 83
    const tagFirst = index % 17
    const tagSecond = index % 11
    const active = index % 3 !== 0 ? 'true' : 'false'

    parts.push(
      '{"id":',
      String(index),
      ',"tag":"item-',
      String(tagFirst),
      '\\"q\\\\',
      String(tagSecond),
      '","active":',
      active,
      ',"metrics":{"score":',
      String(score),
      ',"weight":',
      String(weight),
      ',"flags":[',
      String(flagFirst),
      ',',
      String(flagSecond),
      ',',
      String(flagThird),
      ']}}',
    )
  }

  parts.push(']')
  return parts.join('')
}

function skipWhitespace(state: ParserState): void {
  while (state.position < state.total) {
    const code = state.source.charCodeAt(state.position)
    if (code === 32 || code === 10 || code === 13 || code === 9) {
      state.position++
    } else {
      return
    }
  }
}

function parseStringHash(state: ParserState): number {
  state.position++
  let hash = 0
  let length = 0

  while (state.position < state.total) {
    const code = state.source.charCodeAt(state.position)
    state.position++

    if (code === 34) {
      return (length * 1009 + hash) % MODULUS
    }

    if (code === 92) {
      if (state.position < state.total) {
        const escaped = state.source.charCodeAt(state.position)
        state.position++
        hash = (hash * 31 + escaped) % MODULUS
        length++
      }
    } else {
      hash = (hash * 31 + code) % MODULUS
      length++
    }
  }

  return (length * 1009 + hash) % MODULUS
}

function parseInteger(state: ParserState): number {
  let sign = 1
  if (state.position < state.total && state.source.charCodeAt(state.position) === 45) {
    sign = -1
    state.position++
  }

  let value = 0
  while (state.position < state.total) {
    const code = state.source.charCodeAt(state.position)
    if (code >= 48 && code <= 57) {
      value = value * 10 + (code - 48)
      state.position++
    } else {
      return sign * value
    }
  }

  return sign * value
}

function parseValue(state: ParserState): number {
  skipWhitespace(state)
  if (state.position >= state.total) {
    return 0
  }

  const code = state.source.charCodeAt(state.position)

  if (code === 123) {
    state.position++
    state.objectCount++
    let aggregate = 17
    skipWhitespace(state)

    if (state.position < state.total && state.source.charCodeAt(state.position) === 125) {
      state.position++
      return aggregate
    }

    while (state.position < state.total) {
      skipWhitespace(state)
      const keyHash = parseStringHash(state)
      skipWhitespace(state)
      state.position++
      const valueHash = parseValue(state)
      state.fieldCount++
      const entryHash = (keyHash + valueHash) % MODULUS
      aggregate = (aggregate * 131 + entryHash) % MODULUS
      skipWhitespace(state)

      if (state.position < state.total) {
        const separator = state.source.charCodeAt(state.position)
        state.position++
        if (separator === 125) {
          return aggregate
        }
      } else {
        return aggregate
      }
    }

    return aggregate
  }

  if (code === 91) {
    state.position++
    let aggregate = 29
    skipWhitespace(state)

    if (state.position < state.total && state.source.charCodeAt(state.position) === 93) {
      state.position++
      return aggregate
    }

    while (state.position < state.total) {
      const elementHash = parseValue(state)
      aggregate = (aggregate * 131 + elementHash) % MODULUS
      skipWhitespace(state)

      if (state.position < state.total) {
        const separator = state.source.charCodeAt(state.position)
        state.position++
        if (separator === 93) {
          return aggregate
        }
      } else {
        return aggregate
      }
    }

    return aggregate
  }

  if (code === 34) {
    return parseStringHash(state)
  }

  if (code === 116) {
    state.position += 4
    state.trueCount++
    return 1
  }

  if (code === 102) {
    state.position += 5
    return 0
  }

  return parseInteger(state)
}

function run(size: number): string {
  const document = buildJsonDocument(size)
  const state: ParserState = {
    source: document,
    position: 0,
    total: document.length,
    objectCount: 0,
    fieldCount: 0,
    trueCount: 0,
  }

  const rootHash = parseValue(state)
  return `${state.objectCount}:${state.fieldCount}:${state.trueCount}:${rootHash}`
}

const size = Number(process.argv[2] ?? 1500)
console.log(run(size))
