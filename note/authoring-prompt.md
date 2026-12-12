# Term Authoring Specification

Single-file reference for Term 3.5.0+. One `.term` source compiles to TypeScript (`node`), Rust (`rust`), Swift (`swift`), and Kotlin (`kotlin`) with build-time proofs and optional Lean 4 checking. Concise syntax is the default everywhere. Add `mark base` inside a `role code` entry only when you explicitly want verbose base spelling (`read`, `call`, `code`, `text`, `send back`).

## Project layout

- Place only `deck.term` at a project root. Put source modules under `code/` and tests under `test/`.
- Use `kebab-case` for directories, files, and identifiers. Never abbreviate names (`argument`, `configuration`, `directory`, `environment`, `maximum`, `minimum`, `notice`, `position`, `sequence`).
- Use `rune` instead of `char` for Unicode code-point APIs (`rune-count`, `rune-at`, `rune-code-at`).

## Three-rule indentation tree

Every `.term` file parses into one generic tree before dialect lowering:

1. A space nests the next word under the previous word.
2. A comma pops one level so the next item is a sibling (never past the line head or outside parentheses).
3. Two-space indentation opens children under the line above.

Literals (`'...'`, `42`) and closed calls `f(a, b)` open no depth level. Always parenthesize nested calls in value and condition positions (`add(double(n), 1)`, `fork test, is-above(x, 0)`).

## Values, bindings, and types

- Strings use single quotes with `{expr}` interpolation (`'hello {name}'`). Concatenate text with interpolation, never `add`.
- Multi-line text uses an indented `text` block, never `\n`-escaped single-line strings. Verbatim host code uses indented `role <language>` (`typescript`, `rust`, `swift`, `kotlin`, `code`) with zero escaping and zero interpolation.
- `host <name>, <value>` declares an immutable constant. `save <name>, <value>` creates a mutable binding on first write and updates that outer binding on later writes (`save` never shadows inside inner blocks).
- Dot-member access reads fields and dynamic indices (`user.name`, `items.{index}`). Legacy `user/name` is rejected.
- Built-in scalars: `text`, `number` (checked integer), `float` (64-bit IEEE-754), `boolean`, `void`, `bytes`, `natural-number`.
- Single-argument generics stay inline (`like list, like text`, `like maybe, like number`). Multi-argument generics take indented sibling `like` children (`like hash` with indented `like text` and `like number`).
- Hash literals use `make hash` with indented `save <key>, <value>` entries, never `bind`.

## Forms, tasks, masks, and control flow

- `form <name>` defines a record (`link` fields, `slot` positional fields) or a tagged union (`case <variant>` arms with fields). Construct records with `make <form>` and `bind <field>, <value>`. Construct union variants by `case` name (`make ok, bind value, 42`).
- `task <name>` declares parameters with `take`, return type with bare `like <type>`, and returns with `back <value>`. Mark async tasks `mark async`. Calling a `mark async` Term task awaits automatically, while calling an unmarked host promise requires `wait <call>`.
- Use concise positional calls `foo(a, b)` for 1 or 2 obvious arguments. Use named `bind` arguments for 3 or more arguments or non-obvious flags. A bare task name `foo` is the function value, while `foo()` invokes it.
- `mask <name>` defines a nominal trait and `suit <form>, wear <mask>` implements it.
- `fork test, <boolean-expr>` branches with `hold`, optional `hook test, <expr>` chains, and `miss`.
- `sift <value>` pattern-matches every `case` exhaustively (or finishes with `miss`). Unpack variant fields with exact field names (`link value`, or `link <field>, name <local>` to rename).
- Loops: `walk <list>` (`take item`, optional `take index`), `walk size` (`take index`, `bind base, 0`, `bind head, count`, `hook next`), or `walk test` (`hook test, <cond>`, `hook hold`). Use `turn next` to continue and `halt` to break.
- Exceptions: raise with `halt <form>` or `halt 'message'`, catch with `fork` + `mark unsafe` followed by `halt take` and `take problem`.
- Built-in value heads (`text`, `code`, `read`, `make`, `bind`, `link`, `wait`, `hook`, `term`) match before locals, so reference a local with one of those names as `read <name>` or `bind <name>, <value>`.

## Declarative DSLs and grammar literals

Always prefer Term's declarative DSLs over imperative boilerplate:

- CLI apps: `hook <verb>` with `slot` (positional), `take` (flags), `#` doc comments, and `task <handler>`.
- HTTP servers: `hook /path` with `task get`, `task post`, `task patch`, `task delete`.
- UI and CSS: `view` for declarative markup and `style` for typed CSS rules.
- Repeated code and grammars: `tree`/`fuse` templates and `mine`/`mint` mills.
- Grammar literals: `math(x^2 + 1)` or `$x^2 + 1$`, `glob(**/*.(term|md))`, `pattern([0-9]{2,4})`, `query(...)`, `schedule(0 9 * * 1-5)`.

## Build-time proofs and contracts

- `have <pred>` states a precondition checked at call sites. `must <pred>` states a postcondition (referencing `back`) or loop invariant. `down <expr>` states a decreasing termination measure.
- `rule <name>` declares a theorem with `seat`, `have`, `find`, and `show`.
- Verify with `term prove` (`--lean`, `--emit-proof`, `--replay-only`, `--lock-specs`). All contracts and rules erase before codegen.

## Capabilities, replay, and agent loop

- Declare task effects with `mark pure` or `need <capability>` (`file/read`, `net/http`, `model`). Constrain runs with `--sandbox <pure|script|plugin|local>`, `--allow <cap>`, `--dry-run`, `--record <dir>`, and `term replay <dir>`. Run deterministic tests with `term test --deterministic`.
- Run `term check <file> --format json --fix` for verified `sure` fixes and structured diagnostics (`name`, `code`, `span`, `hint`, `fixes`). Write `hole` where a type or name is unknown.
- Audit drift with `term list --json > before.json` and `term list --diff before.json --strict`. Export grammar with `term show grammar [--format gbnf|ebnf|json]`.
- Start stdio MCP with `term serve mcp` (`term_check`, `term_fix`, `term_patch`, `term_speculate`, `term_context`, `term_run`, `term_test`, `term_prove`, `term_inspect`, `term_diff`, `term_format`).
- Print specs with `term teach [syntax|proofs|dsl|stdlib|mcp|cli] --print`.

## Common mistakes

### 1. Import alias

```term correct
load @term/base/list
  find get, name fetch-item

task first-name
  take names, like list, like text
  like text
  back fetch-item(names, 0)
```

```term wrong
load @term/base/list
  find get as fetch-item

task first-name
  take names, like list, like text
  like text
  back fetch-item(names, 0)
```

### 2. Text interpolation vs add

```term correct
task greet
  take name, like text
  like text
  back 'hello {name}'
```

```term wrong
task greet
  take name, like text
  like text
  back add('hello ', name)
```

### 3. Multi-argument generics

```term correct
task header-size
  take headers
    like hash
      like text
      like number
  like number
  back headers.size
```

```term wrong
task header-size
  take headers, like hash, like text, like number
  like number
  back headers.size
```

### 4. Hash literal entries

```term correct
task defaults
  like hash
    like text
    like number
  save table
    make hash
      save 'limit', 10
  back table
```

```term wrong
task defaults
  like hash
    like text
    like number
  save table
    make hash
      bind limit, 10
  back table
```

### 5. Dot-member access

```term correct
form user
  link name, like text

task pick-label
  take account, like user
  take labels, like list, like text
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

### 6. Condition call parentheses

```term correct
task is-positive
  take value, like number
  like boolean
  fork test, is-above(value, 0)
    hold
      back true
    miss
      back false
```

```term wrong
task is-positive
  take value, like number
  like boolean
  fork test, is-above value 0
    hold
      back true
    miss
      back false
```

### 7. Exact sift field names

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
form box
  case full
    link value, like number
  case empty

task unwrap-box
  take item, like box
  like number
  sift item
    case full
      link valeu
      back value
    case empty
      back 0
```

### 8. Awaiting host promises with wait

```term correct
dock load
  load 'node:fs/promises', name fs

task read-note
  mark async
  take target, like text
  like text
  save content, wait fs.read-file(target, 'utf8')
  back content
```

```term wrong
dock load
  load 'node:fs/promises', name fs

task read-note
  mark async
  take target, like text
  like text
  save content, fs.read-file(target, 'utf8')
  back content
```

### 9. Missing back statement

```term correct
task double-value
  take value, like number
  like number
  back multiply(value, 2)
```

```term wrong
task double-value
  take value, like number
  like number
  save doubled, multiply(value, 2)
```

### 10. Exhaustive sift cases

```term correct
form status
  case ready
  case busy

task label
  take state, like status
  like text
  sift state
    case ready
      back 'ok'
    case busy
      back 'wait'
```

```term wrong
form status
  case ready
  case busy

task label
  take state, like status
  like text
  sift state
    case ready
      back 'ok'
```
