# Term Syntax Specification

Every `.tree` file parses with one indentation-tree parser that knows no language keywords. Dialects (`code`, `host`, `view`, `site`, `call`, `mill`, `book`) interpret the parsed tree through `mine`/`mint` grammars.

## Tree layout rules

Three rules turn characters into a tree:

1. **A space** nests the next word under the word before it.
2. **A comma** pops up one level so the next item becomes a sibling of the item before it. A comma never pops past the head of the line or out of parentheses `(...)`.
3. **2-space indentation** makes an indented line a child of the line above it.

Literals (`<...>`, `42`) and closed calls `f(a, b)` open no depth level, so a comma after one stays at the same depth.

```tree
# These two forms parse to the exact same tree:
save x, add(a, b)

save x
  add
    a
    b
```

Inline call nesting rule: `add double n, 1` pops only `n`, parsing as `add(double(n, 1))`. Wrap the inner call in parentheses (`add(double(n), 1)`) or stack arguments on indented lines.

Comments start with `#` (full-line or trailing after two spaces).

## Concise vs base syntax

Term has one AST with two spellings:

- **Concise spelling** omits words unambiguous by position (`text`, `code`, `read`, `call`, `send back`, `meet`, `hook`).
- **`mark concise`** (enabled per glob in `role.tree`) adds named-label call/record shorthands and `list T` type shorthands.
- **Base spelling** writes every tree node head explicitly and works inside any file, even under `mark concise`.

| Concise | Base longhand | Notes |
| --- | --- | --- |
| `<hello>` | `text <hello>` | Text literal |
| `42` | `code 42` | Number literal |
| `x`, `p/x` | `read x`, `read p/x` | Variable or field read |
| `add(a, b)` | `call add, read(a), read b` | Task call |
| `answer()` | `call answer` | Zero-arg call (`answer` bare is task value) |
| `greet(who)/text` | `save g, call greet, read who` then `read g/text` | Field read off call result |
| `back x` | `send back, read x` | Return from task |
| `and(a, b)`, `or(a, b)` | `meet and` / `meet or` with children | Short-circuiting boolean calls |
| `wait fs/read-file(p)` | `call fs/read-file, read p` + indented `wait true` | Await unmarked host promise |
| `fork test, is-above x, 0` | `fork test` + indented `hook test` | Branch condition |
| `hold`, `miss` | `hook hold`, `hook miss` | Arm heads (`hook test` stays explicit) |
| `walk xs` + `take x` | `walk list, read xs` + `hook next` + `take site, name x` | List iteration |

### Labels under `mark concise`

Enable `mark concise` in `role.tree`:

```tree
role code
  mark concise
  take @/code/**/*.tree
  take @/test/**/*.tree
```

| Under `mark concise` | Base equivalent | Rule |
| --- | --- | --- |
| `gap height(3), width 4` | `call gap` with `bind height, 3` and `bind width, 4` | Parameter label |
| `tags <a>, <b>` | `bind tags` with indented `make list, <a>, <b>` | Multi-value label into `list T` field |
| `loud` | `bind loud, true` | Bare word sets boolean param unless local exists |
| `point x(0), y 0` | `make point` with `bind x, 0` and `bind y, 0` | Form name as head constructs record |
| `list text` | `like list, like text` | Type shorthand in `link`/`take`/`like` |

Built-in value head words (`term`, `text`, `code`, `read`, `make`, `bind`, `link`, `wait`, `hook`) are recognized first even under `mark concise`. To reference a variable or field named `text`, write `read text` or `bind text, <val>`.

## Literals and interpolation

| Syntax | Meaning | Type |
| --- | --- | --- |
| `<hello>` | Text literal (lines inside join with single space) | `text` |
| `<<raw {text}>>` | Raw text (no escapes, no interpolation) | `text` |
| `{name}`, `{p/x}`, `{add(a, 1)}` | Interpolation inside `<...>` (`{` before letter or whole int + `}`) | interpolated |
| `42`, `-7`, `0x1f`, `0b1010`, `0o17`, `0u0041` | Whole integers (decimal, hex, binary, octal, codepoint) | `number` |
| `1.5`, `-3.5` | IEEE-754 64-bit float | `float` |
| `true`, `false` | Booleans | `boolean` |
| `void` | Unit / no value | `void` |
| `term <word>` | Literal symbol word (used in grammars/templates) | `term` |

Text escapes inside `<...>`: `\<`, `\>`, `\{`, `\}`, `\n`, `\r`, `\t`, `\e` (ESC), `\\`. Literal JSON like `<{"a":1}>` needs no escape because `"` starts no interpolation. A bare count like `{3}` interpolates as `3`, so write `\{3\}` or `<<[0-9]{3}>>` in regex patterns.

There is no `decimal` literal or `like decimal` type. Exact base-10 arithmetic uses `big-decimal` from `@term/base/decimal`.

## Declarations and statements

### Forms (records and tagged unions)

```tree
form status
  case open
  case done

form user
  mark hide
  mark sole
  link name, like text
  link role, like text, fall <member>
  link age, like number, need false
  task greet
    take self
    like text
    back <hi, {self/name}>
```

- `link` declares named fields (constructed via `make <form>` + `bind <field>, <val>`). `slot` declares positional fields (`make point, 3, 4`).
- `case` defines sum-type variants. Construct by variant name (`make open`, `make circle, bind radius, 2`), never `make status`. A single-type `case full` / `like text` uses field name `value` (accepts positional `make full, <hi>` or `bind value, <hi>`).
- Variant tag field defaults to `form` (`u/form`), overridable via `mark tag, name kind`.
- `like <parent>` extends a form (`bind` pins inherited fields, `link` adds new ones).
- Methods are `task` blocks indented inside `form` with `take self` as the first input. Call via `greet(u)` or `call u/greet`.
- `mark` options on `form`: `text`, `prop`, `hold`, `shared`, `tag`, `deprecated`, `sole`, `hide`, `ext`, `simp`, `twin`, `flow`.

### Tasks, calls, and pipelines

```tree
task step-up
  take value, like number
  take step, like number, fall 1

  like number

  back add(value, step)

task pipeline
  take n, like number
  like number
  back
    step-up n
      link step-up
```

- `take` declares named inputs (optional default via `fall <val>`). `slot` declares positional-only inputs.
- Standalone `like <type>` declares the return type (omit for `void`).
- Named arguments require explicit `call`: `call step-up` with `bind step, 10` (unless `mark concise` is active).
- Overloading is allowed by parameter count or types within a module. Two identical signatures in one file fail as `duplicate-definition`.
- First-class tasks: parameter type uses nested `like task` (`take`..., `like`, optional `mark async`). Pass bare name `double` for the task value, `double()` for a zero-arg call.
- Chaining via `link` under a call threads the previous result as the first argument of the next task.
- `mark` options on `task`: `async`, `private`, `roam`, `open`, `unsafe`, `deprecated`, `worker`, `simp`, `twin`.

### Variables, constants, and paths

- `save total, 0` declares `total` on first write and reassigns `total` on any later `save total` in the task (even from inside `hold`/`miss` branches, no shadowing). A never-read `save` within 1 edit distance of a read local fails as `stray-save`.
- `host tax, 2` declares an immutable binding (top-level module constant or local constant). Top-level `host` constants made from constants fold at compile time.
- `/` traverses fields and indices: `user/email`, `config/host/port`, `items/0`, `items/{idx}`. Literal indices never use braces (`items/0`, not `items/{0}`).
- `make hash` initializes map entries with `save <key>, <value>` lines (these write map keys, never local variables).

### Pattern matching (`sift`)

```tree
sift item/state
  case open
    back <[ ] {item/title}>
  case done
    back <[x] {item/title}>
```

- Exhaustive on variant forms, `unknown`/`dynamic` (must include `miss`), and caught exceptions. `text` (`case foo`) and `boolean` (`case true`) do not enforce exhaustiveness checks.
- Value expression form: `back sift s` or `save x, sift s` with one expression per arm.
- `link` at the top of a variant arm: if ALL `link <name>` lines match declared fields of that case, only those fields are bound in scope. If ANY `link <name>` is not a declared field, ALL fields are renamed positionally in declaration order.
- Nested patterns and match guards are not supported yet. Nest another `sift` or `fork test` inside the arm.

### Branching (`fork test`)

```tree
fork test
  hook test, is-minimum score, 90
  hold
    back <A>
  hook test, is-minimum score, 80
  hold
    back <B>
  miss
    back <C>
```

- Single-condition form: `fork test, <bool-expr>` followed by `hold` and optional `miss`. Condition must have type `boolean`.
- Value expression form (`back` / `save`): each arm holds exactly one expression, and `miss` is mandatory.
- Multi-branch conditions always write `hook test`.

### Loops (`walk`)

```tree
walk items
  take value
  take index
  fork test, is-below value, 0
    hold
      turn next
  fork test, is-above value, 100
    hold
      halt
```

- **List loop**: `walk <list>` with `take <item>` and optional `take <index>`.
- **Range loop**: `walk size` with `take <i>`, `bind base, 0`, `bind head, n` (exclusive), optional `bind step, -1` (`0` refused), and `hook next`.
- **Condition loop**: `walk test` with `hook test, <cond>` and `hold` (optional `must` invariant, `down` measure).
- **Control & labels**: `turn next` (continue), bare `halt` (break). Label an outer loop with `walk rows, name outer` and jump via `halt, name outer` or `turn next, name outer`.

### Exceptions (`halt`, `mark unsafe`, `halt take`)

```tree
load @term/base/exception
  find excess

form port-excess
  like excess
    bind note, <Port out of range>
    bind thing, <port>

task parse-port
  take raw, like number
  like number
  halt port-excess
  fork test, is-above raw, 65535
    hold
      halt port-excess, bind limit, 65535
  back raw

task safe-port
  take raw, like number
  like number
  fork
    mark unsafe
    back parse-port(raw)
  halt take
    take problem
    sift problem
      case port-excess
        back problem/link/limit
```

- `halt <form>` raises a checked exception (`halt <text>` raises `failure`).
- Top-level `halt <form>` on a task signature enforces a raise bound over the call graph. Omitting `halt` lets the compiler infer the exact raise set.
- Guard block: `fork` with `mark unsafe` as its first line, followed immediately by `halt take` and `take <var>`. `sift` matches caught exceptions exhaustively by exact form identity (`kind`). Inside a `sift` arm, access exception-specific fields via `problem/link/<field>` and envelope fields via `problem/note`, `problem/form`, `problem/code`, `problem/host`, `problem/time`.
- `halt kink` (or `halt kink, problem`) rethrows caught exceptions unchanged. Uncatchable stops (`__TermStop`/panics on integer overflow or OOB when unguarded) always bypass `halt take`.

### Async (`mark async`, `wait`, `tick`)

- Mark async tasks with `mark async` (spreads up call graphs automatically). Calls to Term `mark async` tasks await automatically with nothing written.
- Unmarked host module calls returning promises require `wait fs/read-file(p)` (or `mark async` under `dock load` / `load <mod>` / `find <fn>`).
- `tick f(x)` in statement position fires and forgets without making the caller async or propagating exceptions.
- `tick f(x)` in value position requires `load @term/base/task` (`find spawn`) and returns a job handle (`h/wait()` awaits result and surfaces exceptions). `gather` runs a list of async closures concurrently with sibling cancellation on error.

### Modules (`load`, `find`, `bear`)

- `load @term/base/list` with indented `find length` and `find get, name list-get` (never `find X as Y`).
- Module path lookup order for `./foo` or `@scope/pkg/foo`: `code/foo.tree`, `code/foo/base.tree`, `code/foo/note.tree`, then same at package root (override with `base <root-subdir>` under `load`).
- `bear ./sub` re-exports `./sub`'s public symbols.
- `mark private` restricts tasks to their declaring file (and package `test/` files).

### Compile-time templates (`tree`, `fuse`)

```tree
tree is-tag
  take name, like name
  take tag, like number
  hook fuse
    task is-{name}
      take v, like number
      like boolean
      back is-equal(v, code {tag})

fuse is-tag, green, 1
```

- `take` hole constraints: `like name`, `like number`, `like text`, `like boolean`, plus optional `fall`. Inside `hook fuse`, write `code {tag}` when a hole supplies a numeric literal.
- Splice indented blocks with `site <slot>` inside `hook fuse` and `beam <slot>` inside `fuse`.
- Unroll compile-time enumerations with `walk list, read <enum>` over a `host` of `term` entries, or dynamic dispatch `fuse read <param>`.
- Expansion runs on CST before milling and is unhygienic: pick distinct internal `save` names inside templates.

## Naming and emitted target casing

All Term identifiers, files, and directories use `kebab-case` (`term lint` checks `L001`). Tasks use verbs (`make`, `read-file` without repeating the module prefix), forms use nouns, and exceptions never carry `-error`.

| Term name | TypeScript | Rust | Swift | Kotlin |
| --- | --- | --- | --- | --- |
| `task fits-in-page` | `fitsInPage` | `fits_in_page` | `fitsInPage` | `fitsInPage` |
| `form command-flag` | `CommandFlag` | `CommandFlag` | `CommandFlag` | `CommandFlag` |
| `host max-size` | `maxSize` | `MODULE_MAX_SIZE` | `maxSize` | `maxSize` |
| reserved word `match` | `match` | `match_` | `match` | `match` |

## Top 15 syntax gotchas

1. **Comma inside nested calls**: `add double n, 1` parses as `add(double(n, 1))`. Write `add(double(n), 1)` or stack children.
2. **`add` on text fails**: `add(a, b)` is numeric/mask-only. Concatenate text with `<{a}{b}>`.
3. **Import alias uses `name`, not `as`**: `find get as x` fails. Write `find get, name x`.
4. **`save` does not shadow**: `save x, 2` inside `hold`/`miss`/`walk` overwrites an outer `save x`. Use a new name for a branch-local variable.
5. **`sift` `link` typo trap**: if all `link` lines match fields, it filters fields. If even one `link` misspells a field name, Term silently treats ALL `link` lines as positional renames.
6. **Value-position `fork test`**: under `back` or `save`, each arm holds one expression only and `miss` is required.
7. **Task value vs zero-arg call**: `foo` passes the task function itself. `foo()` calls it with zero arguments.
8. **Value head words as names**: locals or fields named `term`, `text`, `code`, `read`, `make`, `bind`, `link`, `wait`, `hook` require explicit `read <name>` or `bind <name>, <val>` even under `mark concise`.
9. **`make hash` entries use `save`, not `bind`**: `make hash` children are `save key, value` (which populate the map without creating local variables).
10. **`bind` vs `slot` construction**: `form` fields declared with `link` reject positional `make`, and `slot` fields reject named `bind`.
11. **`walk size` upper bound and step**: `bind head` is exclusive, and `bind step, 0` is refused.
12. **Construct variants by case name**: write `make circle, bind radius, 2`, never `make shape`.
13. **Value-position `tick`**: `save h, tick f()` requires `load @term/base/task` with `find spawn`, awaited via `h/wait()`.
14. **Numeric literals cannot receive methods**: write `subtract(24, x)` or `add(n, 1)`, never `24/subtract(x)`.
15. **Multi-branch chains keep `hook test`**: `hold` and `miss` drop `hook`, while `else if` arms write `hook test`.
