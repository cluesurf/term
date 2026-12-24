# Term Authoring Specification

Single-file reference for Term 4.0.0. One `.term` source compiles to TypeScript (`node`), Rust (`rust`), Swift (`swift`), and Kotlin (`kotlin`) with build-time proofs and optional Lean 4 checking. Concise syntax is default everywhere. Add `mark base` inside `role code` only for explicit verbose spelling (`read`, `call`, `code`, `text`, `send back`).

## Built-ins and idioms quick table

| Need | Canonical Term 4.0.0 |
| --- | --- |
| Bindings | `firm x, 1` (immutable), `flex x, 1` (mutable), `save x, 2` (reassign `flex` only) |
| Operators (no `load`) | `add`, `subtract`, `multiply`, `divide`, `modulo`, `is-equal`, `is-unequal`, `is-below`, `is-above`, `is-minimum`, `is-maximum`, `and`, `or`, `not` (`or`/`and` take 2+ args) |
| Lists and hashes | `flex xs, make list`, `xs.push(v)`, `xs.pop()`, `xs.length`, `flex m, make hash`, `m.has(k)`, `m.set(k, v)`, `mark rest` + `rest xs` |
| Branch and match | `case <cond>` (single `if`), `fork` / `case <cond>` / `miss`, `sift <val>` / `case <tag>` / `take <field>` / `miss` |
| Loops and return | `walk <list>` / `take <item>`, `walk case, <cond>`, `walk size` (`bind base`, `bind head`, `hook next`), `back <expr>` |
| Tests and proofs | `test '<desc>'` / `want <bool-expr>`, `lead` / `fall` / `land` / `hold`, `rule <name>` (`take`, `lead`, `hold`, `mark base`, `show`) |
| Execution | Native `term`, native-default `term run`/`term test`, standalone `term run ./script.term` |

## Project layout

- Place only `deck.term` at root; put modules under `code/` and tests under `test/`.
- Use `kebab-case` names with zero abbreviations (`argument`, `configuration`, `directory`, `environment`, `maximum`, `minimum`, `notice`, `position`, `sequence`).
- Prefer `rune` (`rune-count`, `rune-at`, `rune-code-at`), `get-or`, `json.format`, `now-instant`, `now-monotonic`, and receiver methods (`xs.contains(v)`).

## Three-rule indentation tree

1. A space nests the next word under the previous word.
2. A comma pops one level to a sibling (never past line head or outside parens).
3. Two-space indentation opens children under the line above.

Literals (`'...'`, `42`) and closed calls `f(a, b)` open no depth level. Parenthesize nested calls (`add(double(n), 1)`, `case is-above(x, 0)`). Leave one blank line after multi-line blocks.

## Values, bindings, and types

- Single-quoted strings interpolate `{expr}` (`'hello {name}'`). Concatenate text with interpolation, never `add`.
- Multi-line text uses indented `text` blocks (never `\n` escapes). Verbatim host code uses indented `role <language>`.
- `firm <name>, <val>` is immutable; `flex <name>, <val>` is mutable; `save <name>, <val>` reassigns an existing `flex` (`save` never shadows inside inner blocks).
- Dot reads fields and dynamic indices (`user.name`, `items.{index}`). Slash `/` stays for imports, paths, globs, routes, and math division.
- Scalars: `text`, `number` (checked int), `float` (f64), `boolean`, `void`, `bytes`, `natural-number`.
- Generics: single-arg inline (`like list, like text` or `like list text`); multi-arg uses comma siblings (`like hash text, number`) or indented `like` lines.
- Hash literals use `make hash` with indented `save <key>, <value>` entries, never `bind`.

## Forms, tasks, masks, and control flow

- `form <name>` defines records (`link` named, `slot` positional) or tagged unions (`case <variant>`), with optional `suit <param>`. Construct with `make <form>` over stacked `bind <field>, <value>` lines (never comma-chain 2+ `bind`s or indent `bind` under `back make <form>`).
- `task <name>` takes `suit`, `take` params, `like <type>` return, and `back <value>`.
- Use `foo(a, b)` for 1-2 clear args and stacked `bind` lines for 3+ or flags. A bare task name `foo` is the function value, while `foo()` calls it.
- Async: mark async tasks `mark async` (calling one awaits automatically). A higher-order parameter accepting an async callback must put `mark async` inside its `like task` type. Only unmarked host promises (`bind <alias>, name '<spec>'`) need `wait <call>`. Spawn via `tick f(x)`.
- `mask <name>` defines a trait; inline `wear <mask>` inside `form` implements it.
- Branching: single `if` uses `case <bool>`; multi-branch uses `fork` / `case <bool>` / `miss`; `sift <val>` matches `case` exhaustively (or `miss`) binding fields via `take <field>` or `take <field>, name <local>`.
- Loops: `walk <list>` (`take item`, optional `take index`), `walk case, <cond>`, or `walk size` (`take index`, `bind base`, `bind head`, `hook next`). `turn next` continues, `halt` breaks.
- Errors: `mold <name>, like <parent>` + `halt <name>` with stacked `bind` lines; catch with `fork` + `mark unsafe` + `halt take` + `take problem`.
- Tests: `test '<desc>'` uses `want <bool-expr>` or `want snapshot, <text>` (never `want hold`/`want equal`/`want miss`).
- Built-in value heads (`text`, `code`, `read`, `make`, `bind`, `link`, `wait`, `hook`, `term`) outrank locals; reference colliding locals via `read <name>` or `bind <name>, <value>`.

## Declarative DSLs, proofs, and agent loop

- DSLs: `hook <verb>` (CLI), `hook /path` (HTTP), `view`/`look` (UI/CSS), `tree`/`fuse` (templates), multi-mode `mine`/`mint` (`mark stream`, `mark emit`, `mark seek`, `want`), `lace` (serializers), `tool`/`command` (subprocesses), and literals `math(...)`/`$...$`, `glob(...)`, `pattern(...)`, `query(...)`, `schedule(...)`.
- Proofs: `lead` (pre), `fall` (measure), `land` (post on `back`), `hold` (invariant/goal), `rule <name>` (`take`, `lead`, `hold`, `mark base`, `have`, `sole`, `show`). Run `term prove` (`--lean`, `--emit-proof`, `--replay-only`, `--lock-specs`).
- Loop: `mark pure`, `need <cap>`, `--sandbox <pure|script|plugin|local>`, `term test --deterministic`, `term check <file> --format json --fix` (`hole`), `term list --diff before.json --strict`, `term show diagnostic`, `term show symbol`, `term format`, `term serve mcp` (`term_check`, `term_fix`, `term_patch`, `term_speculate`, `term_context`, `term_run`, `term_test`, `term_prove`, `term_inspect`, `term_diff`, `term_format`), `term teach [syntax|proofs|dsl|stdlib|mcp|cli] --print`.

## Common mistakes

### 1. Import alias (`name`, never `as`)

```term correct
load @fate/base/list
  find get, name fetch-item
```

```term wrong
load @fate/base/list
  find get as fetch-item
```

### 2. Text interpolation vs numeric `add`

```term correct
task greet
  take name, like text
  like text
  back 'hello {name}'
```

```term wrong
back add('hello ', name)
```

### 3. Multi-argument generics and hash entries

```term correct
task defaults
  take headers, like hash text, number
  like hash text, number
  firm table
    make hash
      save 'limit', 10
  back table
```

```term wrong
take headers, like hash, like text, like number
# and inside make hash: bind limit, 10
```

### 4. Dot for fields and dynamic indices

```term correct
form user
  link name, like text

task pick-label
  take account, like user
  take labels, like list text
  take index, like number
  like text
  back '{account.name}: {labels.{index}}'
```

```term wrong
form user
  link name, like text

task pick-label
  take account, like user
  like text
  back account/name
```

### 5. Task values vs calls, and condition call parentheses

```term correct
task double-value
  take n, like number
  like number
  back multiply(n, 2)

task is-positive
  take n, like number
  like boolean
  firm fn-value, double-value
  firm doubled, fn-value(n)
  fork
    case is-above(doubled, 0)
      back true
    miss
      back false
```

```term wrong
task is-positive
  take n, like number
  like boolean
  fork
    case is-above n 0
      back true
    miss
      back false
```

### 6. Exact `sift` field names with `take` and exhaustive cases

```term correct
form box
  case full
    link value, like number
  case empty

task unwrap-box
  take item, like box
  like number
  sift item
    case full
      take value
      back value
    case empty
      back 0
```

```term wrong
sift item
  case full
    take valeu
    back value
```

### 7. Higher-order `mark async` callbacks and portable `@fate/base/file` I/O

```term correct
load @fate/base/file
  find read, name read-file

task apply-async
  take transform
    like task
      mark async
      take input, like number
      like number
  take value, like number
  like number
  mark async
  back transform(value)

task read-note
  mark async
  take target, like text
  like text
  firm content, read-file(target)
  back content
```

```term wrong
task double-async
  mark async
  take input, like number
  like number
  back multiply(input, 2)

task apply-sync
  take transform
    like task
      take input, like number
      like number
  take value, like number
  like number
  back transform(value)

task bad-caller
  like number
  back apply-sync(double-async, 4)
```

### 8. Value heads outrank locals, `save` updates `flex`, and explicit `back`

```term correct
task bump-code
  take code, like number
  like number
  flex total, read code
  case is-above(total, 0)
    save total, add(total, 1)
  back total
```

```term wrong
task bump-code
  take code, like number
  like number
  flex total, code
```

### 9. Immutable `firm` vs mutable `flex` and `save`

```term correct
task increment
  like number
  firm step, 1
  flex count, 0
  save count, add(count, step)
  back count
```

```term wrong
task increment
  like number
  firm count, 0
  save count, 1
  back count
```

### 10. Generic type parameters with `suit`

```term correct
form holder
  suit item
  link value, like item

task unwrap
  suit item
  take wrapped, like holder, like item
  like item
  back wrapped.value
```

```term wrong
form holder
  link value, like missing-type
```
