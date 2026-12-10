# Term 3.4 Authoring Prompt

Use this reference when writing or editing modern Term 3.4+ code. Every construct below compiles on TypeScript, Rust, Swift, and Kotlin from a single `.term` source.

## Project layout

- Place only `deck.term` at a project root. Put all source modules in `code/` and all tests in `test/`.
- File names, directories, and identifiers use `kebab-case`. Never abbreviate identifiers (`position`, `argument`, `configuration`, `directory`, `environment`, `maximum`, `minimum`, `notice`, `sequence`).
- Use `rune` instead of `char` in code-point APIs (`rune-count`, `rune-at`, `rune-code-at`).
- Prefer declarative DSLs first: `hook`/`slot`/`take` for CLIs and HTTP routes, `view` for UI, `style` for CSS, `tree`/`fuse` for templates, and `mine`/`mint` for parsers.

## Tree syntax rules

Three rules turn characters into a tree:

1. A space nests the next word under the previous word.
2. A comma pops one level so the next item is a sibling (never past the line head or out of parentheses).
3. Two-space indentation makes children of the line above.

Use parentheses around nested calls in argument position: write `add(double(n), 1)`, not `add double n, 1`.

## Strings and embedded blocks

- Single-quoted strings support escapes and `{expr}` interpolation: `'hello, {name}'`.
- Multi-line text uses an indented `text` block, never `\n`-escaped single-line strings:

```term
host greeting
  text
    Hello, {name}.
    Welcome to Term.
```

- Verbatim host code uses `role <language>` (`role typescript`, `role rust`, `role swift`, `role kotlin`, `role code`) with zero escaping and zero interpolation.
- Concatenate text with interpolation `'{left}{right}'`, never `add(left, right)`.

## Bindings and types

- `host <name>, <value>` declares an immutable constant (module or local).
- `save <name>, <value>` declares a mutable binding on first write and reassigns the same binding on later writes in the task. `save` never shadows across inner blocks.
- Built-in scalar types: `text`, `number` (checked integer), `float` (64-bit IEEE-754), `boolean`, `void`, `bytes`, `natural-number`.
- Single-argument generics: `like list, like text` or `like maybe, like number`.
- Multi-argument generics take indented sibling `like` children, never comma-chained:

```term
take headers
  like hash
    like text
    like text
```

## Forms and tasks

```term
form result-code
  case ok
    link value, like number
  case failed
    link reason, like text

task clamp-upper
  take value, like number
  take ceiling, like number

  like number

  fork test, is-above(value, ceiling)
    hold
      back ceiling
    miss
      back value
```

- Construct `link` records with `make <form>` and `bind <field>, <value>`. Construct `slot` records positionally.
- Construct sum-type variants by `case` name (`make ok, bind value, 42`), never by the parent `form` name.
- Use named `bind` arguments for calls with 3 or more arguments or non-obvious flags. Keep clear 1-argument or 2-argument calls positional (`add(1, 2)`).
- Mark async tasks with `mark async`. Calling a `mark async` Term task awaits automatically.

## Control flow

- Branching: `fork test, <boolean-expr>` with `hold` and optional `miss`. Multi-branch chains keep `hook test` on every branch. Value-position `fork test` (under `back` or `save`) requires `miss` and one expression per arm.
- Pattern matching: `sift <value>` with `case <variant>` (exhaustive on forms and exceptions) and optional `miss`.
- Loops: `walk <list>` (`take item`, optional `take index`), `walk size` (`take index`, `bind base, 0`, `bind head, count`, `hook next`), or `walk test` (`hook test, <cond>`, `hook hold`). Use `turn next` to continue and `halt` to break.
- Exceptions: raise with `halt <form>` or `halt 'message'`. Guard with `fork` + `mark unsafe` followed by `halt take` and `take problem`.

## Grammar literals

Delegate embedded micro-syntax to `mine`/`mint` mills:

- Math: `$x^2 + 2x + 1$` or `math(x^2 + 2x + 1)` (supports Unicode symbols, `{expr}` interpolation, and `\{...\}` set braces).
- Regex: `pattern([0-9]{2,4})`.
- Zsh globs: `glob(**/*.(term|md))`.
- Queries and schedules: `query(...)`, `schedule(0 9 * * 1-5)`.

## Verification and proofs

```term
task safe-divide
  take numerator, like number
  take denominator, like number
  have is-unequal(denominator, 0)

  like number

  back divide(numerator, denominator)

rule double-non-negative
  seat value, like natural-number
  show hold, is-minimum(add(value, value), value)
```

- `have` states a precondition (checked at call sites). `must` states a postcondition (referencing `back`) or loop invariant. `down` states a non-negative decreasing termination measure.
- `rule` declares a theorem using `seat` (universal variable), `have` (named hypothesis), `find` (existential witness), and `show` (goal). Close hard proofs with `calm`, `melt`, `fold`, `sift`, `cite`, `turn`, `link`, or `back`.
- All `have`, `must`, `down`, and `rule` declarations erase completely before code generation.

## Verification workflow

Run these commands (or their MCP tools via `term serve mcp`) in order after every edit:

1. `term check <file>` (or `term check --format json`): fast type, effect, and sandbox verification.
2. `term prove <file>` (add `--lean` for Lean 4 re-check): bounds, divisor, termination, contract, and rule gate.
3. `term test <file>` (add `--case <phrase>` to focus): execute `test '...'` suites.
4. `term format <file>`: apply canonical layout without touching broken files.
5. `term inspect <module>` or `term show symbol <name>`: zero-codegen signature and usage lookup.

## Top 10 mistakes to avoid

1. **Nested calls without parentheses**: `add double n, 1` parses as `add(double(n, 1))`. Write `add(double(n), 1)`.
2. **Using `add` on text**: `add` is numeric. Use `'{left}{right}'` for strings.
3. **Aliasing imports with `as`**: `find get as list-get` fails. Write `find get, name list-get`.
4. **Comma-chaining multi-arg generics**: `like hash, like text, like number` nests `number` inside `text`. Indent `like text` and `like number` as siblings under `like hash`.
5. **Assuming `save` shadows in inner blocks**: `save x, 2` inside `hold` overwrites outer `save x`. Pick a distinct local name when you want a separate variable.
6. **Misspelling a `link` field inside `sift`**: if every `link` matches a declared field name, fields are filtered by name. If any `link` does not match, all `link` lines silently become positional renames.
7. **Confusing task values with zero-argument calls**: `foo` is the task function value, while `foo()` invokes it.
8. **Writing bare value-head names**: locals or fields named `text`, `code`, `read`, `make`, `bind`, `link`, `wait`, `hook`, or `term` require explicit `read <name>` or `bind <name>, <value>`.
9. **Using `bind` inside `make hash`**: map literals use `save <key>, <value>` entries, not `bind`.
10. **Writing `\n`-escaped multi-line strings**: use indented `text` blocks or `role <language>` blocks instead.
