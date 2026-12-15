import { split } from "../../../base/code/text"
import { escapeGlyphs } from "./glyph"
import type { Entity, Glyph, Glyphs, Pieces } from "./glyph"

const __termVariantAngleOpen = Object.freeze({ form: "angle-open" as const })

const __termVariantAngleShut = Object.freeze({ form: "angle-shut" as const })

const __termVariantAmpersand = Object.freeze({ form: "ampersand" as const })

const __termVariantDoubleQuote = Object.freeze({ form: "double-quote" as const })

const __termVariantSingleQuote = Object.freeze({ form: "single-quote" as const })

const __termVariantOtherPoint = Object.freeze({ form: "other-point" as const })

const __termVariantNoGlyph = Object.freeze({ form: "no-glyph" as const })

export function escapeHtml(value: string): string {
  const chars: string[] = split(value, "")
  return writePieces(chars, escapeGlyphs(glyphsOf(chars)))
}

function glyphOf(char: string): Glyph {
  if (char === "<") {
    return __termVariantAngleOpen
  } else if (char === ">") {
    return __termVariantAngleShut
  } else if (char === "&") {
    return __termVariantAmpersand
  } else if (char === "\"") {
    return __termVariantDoubleQuote
  } else if (char === "'") {
    return __termVariantSingleQuote
  }
  return __termVariantOtherPoint
}

function glyphsOf(chars: string[]): Glyphs {
  let backward: Glyphs = __termVariantNoGlyph
  for (const char of chars) {
    backward = { form: "glyph-then", first: glyphOf(char), rest: backward }
  }
  return turnGlyphs(backward, __termVariantNoGlyph)
}

function turnGlyphs(xs: Glyphs, onto: Glyphs): Glyphs {
  while (true) {
    if (xs.form === "no-glyph") {
      return onto
    } else {
      const first = xs.first
      const rest = xs.rest
      const __tail0_0: Glyphs = rest
      const __tail0_1: Glyphs = { form: "glyph-then", first: first, rest: onto }
      xs = __tail0_0
      onto = __tail0_1
      continue
    }
  }
}

function entityText(e: Entity): string {
  if (e.form === "entity-lt") {
    return "&lt;"
  } else if (e.form === "entity-gt") {
    return "&gt;"
  } else if (e.form === "entity-amp") {
    return "&amp;"
  } else if (e.form === "entity-quot") {
    return "&quot;"
  } else {
    return "&#39;"
  }
}

function writePieces(chars: string[], written: Pieces): string {
  let out: string = ""
  let left: Pieces = written
  for (const char of chars) {
    if (left.form === "kept-then") {
      const rest = left.rest
      out = `${out}${char}`
      left = rest
    } else if (left.form === "entity-then") {
      const named = left.named
      const rest = left.rest
      const shown: string = entityText(named)
      out = `${out}${shown}`
      left = rest
    } else {
      out = `${out}${char}`
    }
  }
  return out
}
