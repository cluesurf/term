# Term Authoring Specification

Single-file reference for Term. One `.term` source compiles to TypeScript (`node`), Rust (`rust`), Swift (`swift`), and Kotlin (`kotlin`) with build-time proofs and optional Lean 4 checking. Concise syntax is the default everywhere. Add `mark base` inside `role code` only for explicit verbose base spelling (`read`, `call`, `code`, `text`, `send back`).

## Project layout

- Place only `deck.term` at a project root. Put source modules under `code/` and tests under `test/`.
- Use `kebab-case` for paths and identifiers. Never abbreviate names (`argument`, `configuration`, `directory`, `environment`, `maximum`, `minimum`, `notice`, `position`, `sequence`).
- Use `rune` instead of `char` (`rune-count`, `rune-at`, `rune-code-at`), `get-or`, `json.format`, `now-instant`, `now-monotonic`, and receiver methods (`xs.contains(v)`).

## Three-rule indentation tree

Every `.term` file parses into one generic tree before dialect lowering:

1. A space nests the next word under the previous word.
2. A comma pops one level to a sibling (never past the line head or outside parentheses).
3. Two-space indentation opens children under the line above.

Literals (`'...'`, `42`) and closed calls `f(a, b)` open no depth level. Always parenthesize nested calls in value and condition positions (`add(double(n), 1)`, `fork test, is-above(x, 0)`).

## Values, bindings, and types

- Strings use single quotes with `{expr}` interpolation (`'hello {name}'`). Concatenate text with interpolation, never `add`.
- Multi-line text uses an indented `text` block, never `\n`-escaped strings. Verbatim host code uses indented `role <language>` (`typescript`, `rust`, `swift`, `kotlin`, `code`) with zero escaping and zero interpolation.
- `firm <name>, <value>` declares an immutable binding (module or local). `flex <name>, <value>` declares a mutable local, and `save <name>, <value>` reassigns an existing `flex` binding (`save` never shadows inside inner blocks).
- Dot reads fields and dynamic indices (`user.name`, `items.{index}`). Slash `/` stays for imports, file paths, globs, URL routes, and math division (never `user/name`).
- Scalars: `text`, `number` (checked integer), `float` (IEEE-754 f64), `boolean`, `void`, `bytes`, `natural-number`.
- Generics: single-arg inline (`like list, like text` or `like list text`). Multi-arg uses comma siblings (`like hash text, number`) or indented sibling `like` lines.
- Hash literals use `make hash` with indented `save <key>, <value>` entries, never `bind`.

## Forms, tasks, masks, and control flow

- `form <name>` defines a record (`link` fields, `slot` positional fields) or tagged union (`case <variant>` arms), with optional `suit <param>` generics. Construct records with `make <form>` + `bind <field>, <value>`, and variants by `case` name (`make ok, bind value, 42` or `make ok(42)`).
- `task <name>` takes optional `suit <param>` generics, `take` parameters, bare `like <type>` return type, and returns with `back <value>`.
- Use positional calls `foo(a, b)` for 1 or 2 clear arguments and named `bind` for 3+ arguments or flags. A bare task name `foo` is the function value, while `foo()` calls it.
- Async: mark async tasks `mark async`. Calling a `mark async` Term task awaits automatically (never add redundant `wait`). A higher-order parameter accepting an async callback must put `mark async` inside its `like task` type. Only unmarked host promises (`dock load`) need `wait <call>`. Spawn without waiting via `tick f(x)`.
- `mask <name>` defines a nominal trait and inline `wear <mask>` inside `form <name>` implements it.
- `fork test, <bool>` branches with `hold`, optional `hook test, <bool>`, and `miss`.
- `sift <value>` matches every `case` exhaustively (or finishes with `miss`). Unpack fields with exact names (`link value`, or `link <field>, name <local>`).
- Loops: `walk <list>` (`take item`, optional `take index`), `walk size` (`take index`, `bind base, 0`, `bind head, count`, `hook next`), or `walk test` (`hook test, <cond>`, `hook hold`). Use `turn next` to continue and `halt` to break.
- Exceptions: raise with `halt <form>` or `halt 'message'`, catch with `fork` + `mark unsafe` + `halt take` + `take problem`.
- Built-in value heads (`text`, `code`, `read`, `make`, `bind`, `link`, `wait`, `hook`, `term`) match before locals, so reference a colliding local as `read <name>` or `bind <name>, <value>`.

## Declarative DSLs and grammar literals

Prefer Term's declarative DSLs over imperative boilerplate:

- CLI apps: `hook <verb>` with `slot`, `take`, `#` doc comments, and `task <handler>`.
- HTTP servers: `hook /path` with `task get`, `post`, `patch`, `delete`.
- UI and CSS: `view` for markup and `style` for typed CSS rules.
- Templates and grammars: `tree`/`fuse` templates and `mine`/`mint` mills.
- Grammar literals: `math(x^2 + 1)` or `$x^2 + 1$`, `glob(**/*.(term|md))`, `pattern([0-9]{2,4})`, `query(...)`, `schedule(0 9 * * 1-5)`.

## Build-time proofs and contracts

- `have <pred>` states a precondition checked at call sites. `must <pred>` states a postcondition (`back`) or loop invariant. `down <expr>` states a decreasing termination measure.
- `rule <name>` declares a theorem with `seat`, `have`, `find`, and `show`.
- Verify with `term prove` (`--lean`, `--emit-proof`, `--replay-only`, `--lock-specs`). All contracts and rules erase before codegen.

## Capabilities, replay, and agent loop

- Declare effects with `mark pure` or `need <capability>` (`file/read`, `net/http`, `model`). Constrain runs with `--sandbox <pure|script|plugin|local>`, `--allow <cap>`, `--dry-run`, `--record <dir>`, and `term replay <dir>`. Deterministic tests: `term test --deterministic`.
- Run `term check <file> --format json --fix` for verified `sure` fixes and structured diagnostics (`name`, `code`, `span`, `hint`, `fixes`). Write `hole` where a type or name is unknown.
- Audit drift with `term list --json > before.json` and `term list --diff before.json --strict`. Export grammar with `term show grammar [--format gbnf|ebnf|json]`.
- Start stdio MCP with `term serve mcp` (`term_check`, `term_fix`, `term_patch`, `term_speculate`, `term_context`, `term_run`, `term_test`, `term_prove`, `term_inspect`, `term_diff`, `term_format`).
- Print specs with `term teach [syntax|proofs|dsl|stdlib|mcp|cli] --print`.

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
