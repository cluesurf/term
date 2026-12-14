# Term Authoring Specification

Single-file reference for Term 4.0.0. One `.term` source compiles to TypeScript (`node`), Rust (`rust`), Swift (`swift`), and Kotlin (`kotlin`) with build-time proofs and optional Lean 4 checking. Concise syntax is the default everywhere. Add `mark base` inside `role code` only for explicit verbose spelling (`read`, `call`, `code`, `text`, `send back`).

## Built-ins and idioms quick table

| Need | Canonical Term 4.0.0 |
| --- | --- |
| Bindings | `firm x, 1` (immutable), `flex x, 1` (mutable), `save x, 2` (reassign existing `flex` only) |
| Operators (no `load`) | `add`, `subtract`, `multiply`, `divide`, `modulo`, `is-equal`, `is-unequal`, `is-below`, `is-above`, `is-minimum`, `is-maximum`, `and`, `or`, `not` (`or`/`and` accept 2+ args) |
| Lists and hashes | `flex xs, make list`, `xs.push(v)`, `xs.pop()`, `xs.length`, `flex m, make hash`, `m.has(k)`, `m.set(k, v)`, `mark rest` + `rest xs` |
| Branch and match | `fork test, <cond>` / `hold` / `miss`, `sift <val>` / `case <tag>` / `miss` |
| Loops and return | `walk <list>` / `take <item>`, `walk test` / `hook test, <cond>` / `hook hold`, `walk size` (`bind base`, `bind head`, `hook next`), `back <expr>` |
| Execution | Native `term` (`~/.base/@term/code/call/term`), native-default `term run` and `term test` |

## Project layout

- Place only `deck.term` at a project root. Put source modules under `code/` and tests under `test/`.
- Use `kebab-case` for paths and identifiers. Never abbreviate (`argument`, `configuration`, `directory`, `environment`, `maximum`, `minimum`, `notice`, `position`, `sequence`).
- Use `rune` over `char` (`rune-count`, `rune-at`, `rune-code-at`), `get-or`, `json.format`, `now-instant`, `now-monotonic`, and receiver methods (`xs.contains(v)`).

## Three-rule indentation tree

1. A space nests the next word under the previous word.
2. A comma pops one level to a sibling (never past the line head or outside parentheses).
3. Two-space indentation opens children under the line above.

Literals (`'...'`, `42`) and closed calls `f(a, b)` open no depth level. Always parenthesize nested calls in value and condition positions (`add(double(n), 1)`, `fork test, is-above(x, 0)`).

## Values, bindings, and types

- Strings use single quotes with `{expr}` interpolation (`'hello {name}'`). Concatenate text with interpolation, never `add`.
- Multi-line text uses indented `text` blocks (never `\n`-escaped strings). Verbatim host code uses indented `role <language>` (`typescript`, `rust`, `swift`, `kotlin`, `code`).
- `firm <name>, <value>` declares an immutable binding. `flex <name>, <value>` declares a mutable local, and `save <name>, <value>` reassigns an existing `flex` binding (`save` never shadows inside inner blocks).
- Dot reads fields and dynamic indices (`user.name`, `items.{index}`). Slash `/` stays for imports, paths, globs, URL routes, and math division (never `user/name`).
- Scalars: `text`, `number` (checked integer), `float` (f64), `boolean`, `void`, `bytes`, `natural-number`.
- Generics: single-arg inline (`like list, like text` or `like list text`). Multi-arg uses comma siblings (`like hash text, number`) or indented sibling `like` lines.
- Hash literals use `make hash` with indented `save <key>, <value>` entries, never `bind`.

## Forms, tasks, masks, and control flow

- `form <name>` defines records (`link` named, `slot` positional) or tagged unions (`case <variant>`), with optional `suit <param>` generics. Construct records with `make <form>` + `bind <field>, <value>` and variants by case name (`make ok, bind value, 42`).
- `task <name>` takes optional `suit <param>`, `take` parameters, bare `like <type>` return type, and returns with `back <value>`.
- Use `foo(a, b)` for 1 or 2 clear arguments and `bind` for 3+ arguments or flags. A bare task name `foo` is the function value, while `foo()` calls it.
- Async: mark async tasks `mark async`. Calling a `mark async` Term task awaits automatically. A higher-order parameter accepting an async callback must put `mark async` inside its `like task` type. Only unmarked host promises (`dock load`) need `wait <call>`. Spawn without waiting via `tick f(x)`.
- `mask <name>` defines a nominal trait and inline `wear <mask>` inside `form <name>` implements it.
- `fork test, <bool>` branches with `hold`, optional `hook test, <bool>`, and `miss`. `sift <value>` matches every `case` exhaustively (or finishes with `miss`) and unpacks fields with `link value` or `link <field>, name <local>`.
- Loops: `walk <list>` (`take item`, optional `take index`), `walk size` (`take index`, `bind base, 0`, `bind head, count`, `hook next`), or `walk test` (`hook test, <cond>`, `hook hold`). `turn next` continues and `halt` breaks.
- Exceptions: raise with `halt <form>` or `halt 'message'`, catch with `fork` + `mark unsafe` + `halt take` + `take problem`.
- Built-in value heads (`text`, `code`, `read`, `make`, `bind`, `link`, `wait`, `hook`, `term`) match before locals, so reference a colliding local as `read <name>` or `bind <name>, <value>`.

## Declarative DSLs, proofs, and agent loop

- DSLs: `hook <verb>` (`slot`, `take`, `#` docs) for CLIs, `hook /path` (`task get`/`post`/`patch`/`delete`) for HTTP, `view` and `style` for UI/CSS, `tree`/`fuse` for templates, `mine`/`mint` for grammars, literals `math(...)`/`$...$`, `glob(...)`, `pattern(...)`, `query(...)`, `schedule(...)`.
- Proofs: `have <pred>` preconditions, `must <pred>` postconditions (`back`) or loop invariants, `down <expr>` termination, `rule <name>` (`seat`, `have`, `find`, `show`). Run `term prove` (`--lean`, `--emit-proof`, `--replay-only`, `--lock-specs`).
- Capabilities and loop: `mark pure`, `need <capability>`, `--sandbox <pure|script|plugin|local>`, `--allow <cap>`, `--record <dir>`, `term replay <dir>`, `term test --deterministic`. Run `term check <file> --format json --fix` (write `hole` when uncertain), `term list --diff before.json --strict`, `term show grammar --format gbnf`, `term serve mcp` (`term_check`, `term_fix`, `term_patch`, `term_speculate`, `term_context`, `term_run`, `term_test`, `term_prove`, `term_inspect`, `term_diff`, `term_format`), and `term teach [syntax|proofs|dsl|stdlib|mcp|cli] --print`.

## Common mistakes

### 1. Import alias (`name`, never `as`)

```term correct
load @term/base/list
  find get, name fetch-item
```

```term wrong
load @term/base/list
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
  fork test, is-above(doubled, 0)
    hold back true
    miss back false
```

```term wrong
task is-positive
  take n, like number
  like boolean
  fork test, is-above n 0
    hold back true
    miss back false
```

### 6. Exact `sift` field names and exhaustive cases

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
      link value
      back value
    case empty
      back 0
```

```term wrong
sift item
  case full
    link valeu
    back value
```

### 7. Higher-order `mark async` callbacks vs host `wait`

```term correct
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

dock load
  load 'node:fs/promises', name fs
task read-note
  mark async
  take target, like text
  like text
  firm content, wait fs.read-file(target, 'utf8')
  back content
```

```term wrong
dock load
  load 'node:fs/promises', name fs
task read-note
  mark async
  take target, like text
  like text
  firm content, fs.read-file(target, 'utf8')
  back content
```

### 8. Value heads outrank locals, `save` updates `flex`, and explicit `back`

```term correct
task bump-code
  take code, like number
  like number
  flex total, read code
  fork test, is-above(total, 0)
    hold save total, add(total, 1)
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
