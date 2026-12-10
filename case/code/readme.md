# code

An advanced reference showcase exercising Term's shorthand syntax and embedded grammar literals in real, tested combinations.

## Idioms demonstrated

- Typst-based `math(...)` and `$...$` literals with direct Unicode symbols (`α`, `∑`, `∫`, `∀`, `∈`, `ℝ`, `∞`), live `{expr}` Term interpolation, unescaped multi-item and builder sets (`{foo,bar}`, `{x | x in RR}`, `{{a, b}, {c, d}}`, `{a, {elem}}`), escaped singleton sets (`\{x}`), AST traversal with `sift`, and rendering to LaTeX, Typst, MathML, and SVG (`code/math.term`)
- Dimensional physics/currency units (`@term/base/unit`), sets (`@term/base/set`), intervals (`@term/base/range`), live `$...$` rendering, and build-time `have` / `must` / `rule` proofs (`code/note.term`)
- Embedded grammar literals `glob(...)`, tiered `pattern(...)` (preserving `{2,4}` quantifiers alongside `{prefix}` interpolation, `\u(03bb)` / `\x(41)` escapes, Hopcroft DFA lowering, named captures, lookbehind, and recursion), `schedule(...)` cron expressions, and `query(...)` SQL with `{expr}` interpolation and `$1, $2` parameterization (`code/grammars.term`)
- All text scopes (`'...'`, `text ...`, `text(...)`, indented `text` blocks), verbatim embedded language roles (`role typescript`, `role rust`, `role json`, `role code(...)`), catalog literals (`date(...)`, `email(...)`, `link(...)`, `role color(...)`), and radix/rune numbers (`0x1234`, `0b1010_0101`, `0o755`, `0u03bb`) (`code/grammars.term`)
- Concise mode (`mark concise`) with bare form/variant constructors, property-head calls with bare boolean flags and repeated list accumulation, `sift`, `walk` with element + index, anonymous `task` callbacks, compile-time folded `host` interpolation, `tree`/`fuse` code generation, and an end-to-end pipeline combining every shorthand (`code/concise.term`)
- Parameterized `form` types, generic `task` functions with `head`, trait-constrained generics (`head left, need describer`), and higher-order combinators (`code/generics.term`)
- Declarative CLI routing via `hook` and `take` (`code/boot.term`)

## Commands

From inside `case/code`:

```sh
term check code/boot.term
term test
term prove
term run
term run showcase --section math
term run showcase --section note
term run showcase --section grammars
term run showcase --section concise
term run showcase --section generics
term format --check
term lint
```
