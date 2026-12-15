const __termVariantEntityLt = Object.freeze({ form: "entity-lt" as const })

const __termVariantEntityGt = Object.freeze({ form: "entity-gt" as const })

const __termVariantEntityAmp = Object.freeze({ form: "entity-amp" as const })

const __termVariantEntityQuot = Object.freeze({ form: "entity-quot" as const })

const __termVariantEntityApos = Object.freeze({ form: "entity-apos" as const })

const __termVariantOtherPoint = Object.freeze({ form: "other-point" as const })

const __termVariantNoPiece = Object.freeze({ form: "no-piece" as const })

const __termVariantDoubleQuote = Object.freeze({ form: "double-quote" as const })

const __termVariantSingleQuote = Object.freeze({ form: "single-quote" as const })

const __termVariantAngleOpen = Object.freeze({ form: "angle-open" as const })

const __termVariantAngleShut = Object.freeze({ form: "angle-shut" as const })

const __termVariantAmpersand = Object.freeze({ form: "ampersand" as const })

const __termVariantNoGlyph = Object.freeze({ form: "no-glyph" as const })

export type Glyph =
  | { form: "angle-open" }
  | { form: "angle-shut" }
  | { form: "ampersand" }
  | { form: "double-quote" }
  | { form: "single-quote" }
  | { form: "other-point" }

export type Glyphs =
  | { form: "no-glyph" }
  | { form: "glyph-then"; first: Glyph; rest: Glyphs }

export type Entity =
  | { form: "entity-lt" }
  | { form: "entity-gt" }
  | { form: "entity-amp" }
  | { form: "entity-quot" }
  | { form: "entity-apos" }

export type Pieces =
  | { form: "no-piece" }
  | { form: "kept-then"; kept: Glyph; rest: Pieces }
  | { form: "entity-then"; named: Entity; rest: Pieces }

export function escapeGlyph(g: Glyph, rest: Pieces): Pieces {
  if (g.form === "angle-open") {
    return { form: "entity-then", named: __termVariantEntityLt, rest: rest }
  } else if (g.form === "angle-shut") {
    return { form: "entity-then", named: __termVariantEntityGt, rest: rest }
  } else if (g.form === "ampersand") {
    return { form: "entity-then", named: __termVariantEntityAmp, rest: rest }
  } else if (g.form === "double-quote") {
    return { form: "entity-then", named: __termVariantEntityQuot, rest: rest }
  } else if (g.form === "single-quote") {
    return { form: "entity-then", named: __termVariantEntityApos, rest: rest }
  } else {
    return { form: "kept-then", kept: __termVariantOtherPoint, rest: rest }
  }
}

export function escapeGlyphs(xs: Glyphs): Pieces {
  if (xs.form === "no-glyph") {
    return __termVariantNoPiece
  } else {
    const first = xs.first
    const rest = xs.rest
    return escapeGlyph(first, escapeGlyphs(rest))
  }
}

export function escapeTextGlyph(g: Glyph, rest: Pieces): Pieces {
  if (g.form === "angle-open") {
    return { form: "entity-then", named: __termVariantEntityLt, rest: rest }
  } else if (g.form === "angle-shut") {
    return { form: "entity-then", named: __termVariantEntityGt, rest: rest }
  } else if (g.form === "ampersand") {
    return { form: "entity-then", named: __termVariantEntityAmp, rest: rest }
  } else if (g.form === "double-quote") {
    return { form: "kept-then", kept: __termVariantDoubleQuote, rest: rest }
  } else if (g.form === "single-quote") {
    return { form: "kept-then", kept: __termVariantSingleQuote, rest: rest }
  } else {
    return { form: "kept-then", kept: __termVariantOtherPoint, rest: rest }
  }
}

export function escapeTextGlyphs(xs: Glyphs): Pieces {
  if (xs.form === "no-glyph") {
    return __termVariantNoPiece
  } else {
    const first = xs.first
    const rest = xs.rest
    return escapeTextGlyph(first, escapeTextGlyphs(rest))
  }
}

export function escapeAttrGlyph(g: Glyph, rest: Pieces): Pieces {
  if (g.form === "angle-open") {
    return { form: "kept-then", kept: __termVariantAngleOpen, rest: rest }
  } else if (g.form === "angle-shut") {
    return { form: "kept-then", kept: __termVariantAngleShut, rest: rest }
  } else if (g.form === "ampersand") {
    return { form: "entity-then", named: __termVariantEntityAmp, rest: rest }
  } else if (g.form === "double-quote") {
    return { form: "entity-then", named: __termVariantEntityQuot, rest: rest }
  } else if (g.form === "single-quote") {
    return { form: "kept-then", kept: __termVariantSingleQuote, rest: rest }
  } else {
    return { form: "kept-then", kept: __termVariantOtherPoint, rest: rest }
  }
}

export function escapeAttrGlyphs(xs: Glyphs): Pieces {
  if (xs.form === "no-glyph") {
    return __termVariantNoPiece
  } else {
    const first = xs.first
    const rest = xs.rest
    return escapeAttrGlyph(first, escapeAttrGlyphs(rest))
  }
}

export function glyphOfEntity(e: Entity): Glyph {
  if (e.form === "entity-lt") {
    return __termVariantAngleOpen
  } else if (e.form === "entity-gt") {
    return __termVariantAngleShut
  } else if (e.form === "entity-amp") {
    return __termVariantAmpersand
  } else if (e.form === "entity-quot") {
    return __termVariantDoubleQuote
  } else {
    return __termVariantSingleQuote
  }
}

export function unescapeGlyphs(xs: Pieces): Glyphs {
  if (xs.form === "no-piece") {
    return __termVariantNoGlyph
  } else if (xs.form === "kept-then") {
    const kept = xs.kept
    const rest = xs.rest
    return { form: "glyph-then", first: kept, rest: unescapeGlyphs(rest) }
  } else {
    const named = xs.named
    const rest = xs.rest
    return { form: "glyph-then", first: glyphOfEntity(named), rest: unescapeGlyphs(rest) }
  }
}
