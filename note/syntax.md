# Fate Syntax Specification

Every `.fate` file parses with one indentation-tree parser that knows no language keywords. Dialects (`code`, `host`, `view`, `site`, `call`, `mill`, `book`) interpret the parsed tree through `mine`/`mint` grammars.

## Tree layout rules

Three rules turn characters into a tree:

1. **A space** nests the next word under the word before it.
2. **A comma** closes one level so the next item becomes a sibling of the item before it. A comma never closes past the head of the line or out of parentheses `(...)`.
3. **2-space indentation** makes an indented line a child of the line above it.

Literals (`'...'`, `42`) and closed calls `f(a, b)` open no depth level, so a comma after one stays at the same depth.

```fate
# These two forms parse to the exact same tree:
firm x, add(a, b)

firm x
  add
    a
    b
```

Inline call nesting rule: `add double n, 1` closes only `n`, parsing as `add(double(n, 1))`. Wrap the inner call in parentheses (`add(double(n), 1)`) or stack arguments on indented lines. Leave one blank line after any multi-line block before the next sibling statement.

Comments start with `#` (full-line or trailing after two spaces).

## Concise default vs base syntax

Fate has one AST with two spellings:

- **Concise spelling** is the default everywhere and omits words unambiguous by position (`text`, `code`, `read`, `call`, `send back`, `meet`, `hook`), supports receiver methods (`xs.push(v)`, `xs.get(i)`, `xs.length`, `s.trim()`), named-label shorthands, and `list T` / `hash K, V` type shorthands.
- **Base spelling** (`mark base` inside `role code`) writes every tree node head explicitly and stays valid inside any file.

| Concise | Base longhand | Notes |
| --- | --- | --- |
| `'hello'` | `text 'hello'` | Single-quoted text literal |
| `42` | `code 42` | Number literal |
| `x`, `p.x` | `read x`, `read p.x` | Variable or field read |
| `add(a, b)` | `call add, read(a), read b` | Task call |
| `answer()` | `call answer` | Zero-arg call (`answer` bare is task value) |
| `greet(who).text` | `firm g, call greet, read who` then `read g.text` | Field read off call result |
| `xs.push(v)`, `xs.get(0)` | `call push, read xs, read v` | Receiver method call |
| `back x` | `send back, read x` | Return from task |
| `and(a, b)`, `or(a, b)` | `meet and` / `meet or` with children | Short-circuiting variadic boolean calls (2+ operands) |
| `wait fs.read-file(p)` | `call fs.read-file, read p` + indented `wait true` | Await unmarked host promise |
| `case is-above(x, 0)` | single-branch conditional | Single `if` without `miss` |
| `fork` / `case c` / `miss` | multi-branch conditional | Multi-arm `if` / `else if` / `else` |
| `walk xs` + `take x` | `walk list, read xs` + `hook next` + `take site, name x` | List iteration |
| `walk case, cond` | condition loop | While loop with optional `hold` / `fall` |

### Labels and Zsh-style globs in `base/role.fate`

Match file paths with Zsh-style globs in `base/role.fate` (concise syntax is active by default, add `mark base` only to opt into verbose spelling):

```fate
role book
  take @/book/**/*.fate
    miss @/book/**/(code|view)/**/*.fate

role code
  take @/code/**/*.fate
  take @/book/**/(code|view)/**/*.fate
  take @/test/**/*.fate
```

Zsh-style glob operators supported in `role.fate` and `glob(...)`:

- `*` matches zero or more non-slash characters within a path segment
- `**` matches across path segments, and `**/` matches zero or more directory levels
- `?` matches one non-slash character
- `[abc]`, `[a-z]`, `[!abc]` match (or exclude) a single non-slash character class
- `(foo|bar)` matches alternatives and nests recursively `(a|(b|c))`, with wildcards inside `(*test|spec*)` and optional postfix quantifiers `?`, `*`, `+`
- Backslash escapes (`\*`, `\?`, `\(`, `\)`, `\|`, `\[`, `\]`, `\+`, `\\`) match metacharacters literally
- Curly braces `{` and `}` are plain literal characters in globs (not alternation), so they never conflict with Fate interpolation

| Concise default | Base equivalent | Rule |
| --- | --- | --- |
| `gap height(3), width 4` | `call gap` with `bind height, 3` and `bind width, 4` | Parameter label |
| `tags 'a', 'b'` | `bind tags` with indented `make list, 'a', 'b'` | Multi-value label into `list T` field |
| `loud` | `bind loud, true` | Bare word sets boolean param unless local exists |
| `point x(0), y 0` | `make point` with `bind x, 0` and `bind y, 0` | Form name as head constructs record |
| `list text` | `like list, like text` | Type shorthand in `link`/`take`/`like` |

Built-in value head words (`text`, `code`, `read`, `make`, `bind`, `link`, `wait`, `hook`, `term`) are recognized first. To reference a variable or field with one of those names, write `read <name>` or `bind <name>, <val>`.

## Literals, text scopes, and interpolation

| Syntax | Meaning | Type |
| --- | --- | --- |
| `'hello'` | Single-quoted text literal (escapes and `{expr}` interpolation) | `text` |
| `text Hello World` | Inline text scope to end of line (escapes and interpolation) | `text` |
| `text(Hello Wo(r)ld)` | Balanced-paren text scope (inner parens stay verbatim, escapes and interpolation) | `text` |
| `text` / `role text` + indented block | Multi-line dedented text block preserving blank lines and interpolation | `text` |
| `role fate` / `role code` | Verbatim embedded block (zero escapes, zero interpolation) | `text` |
| `{name}`, `{p.x}`, `{add(a, 1)}` | Interpolation inside text (`{` before letter or whole int + `}`) | interpolated |
| `42`, `-7`, `0x1f`, `0b1010`, `0o17`, `0u03bb` | Whole integers (decimal, hex, binary, octal, Unicode scalar codepoint) | `number` |
| `1.5`, `-3.5` | IEEE-754 64-bit float | `float` |
| `true`, `false` | Booleans | `boolean` |
| `void` | Unit / no value | `void` |

### Escape sequences

Inside `'...'`, `text ...`, `text(...)`, and indented `text` / `role text` blocks:

| Escape | Meaning |
| --- | --- |
| `\0` | Null (U+0000) |
| `\a` | Alert / bell (U+0007) |
| `\b` | Backspace (U+0008) |
| `\t` | Horizontal tab (U+0009) |
| `\n` | Line feed (U+000A) |
| `\v` | Vertical tab (U+000B) |
| `\f` | Form feed (U+000C) |
| `\r` | Carriage return (U+000D) |
| `\e` | Escape (U+001B) |
| `\\`, `\'`, `\"`, `\[`, `\]`, `\(`, `\)`, `\{`, `\}` | Literal punctuation character |
| `\u(hhhh)` | Unicode scalar value in hex (e.g. `\u(03bb)` for `λ`, `\u(1f600)` for `😀`) |
| `\x(hh)` | Hex code point (e.g. `\x(41)` for `A`, `\x(1234)`) |

Literal JSON like `'{"a":1}'` needs no escape because `"` starts no interpolation. A bare whole number like `{3}` interpolates as `3`, so write `\{3\}` inside single-quoted text or use `pattern(...)` for regex quantifiers like `[0-9]{3}`. Never write `\n`-escaped multi-line strings: use an indented `text` block instead.

### Grammar literals

Grammar literals delegate parsing to declarative `mine`/`mint` mills under `@fate/grammar/text/*`:

| Syntax | Grammar | Notes |
| --- | --- | --- |
| `math(x^2 + 2x + 1)` or `$x^2$` | `@fate/grammar/text/math` | Math notation, Unicode symbols (`α`, `β`), `{expr}` interpolation, `\{...\}` set braces |
| `pattern([0-9]{2,4})` | `@fate/grammar/text/pattern` | Regular expression preserving numeric quantifiers `{n}` / `{n,m}` alongside `{expr}` interpolation |
| `glob(**/*.(ts|js))` | `@fate/grammar/text/glob` | Zsh-style path glob |
| `query(select * from users where id = {{user-id}})` | `@fate/grammar/text/query` | Parameterized SQL/query literal |
| `schedule(0 9 * * 1-5)` | `@fate/grammar/text/schedule` | Cron schedule literal |

There is no `decimal` literal or `like decimal` type. Exact base-10 arithmetic uses `big-decimal` from `@fate/base/decimal`.

## Declarations and statements

### Forms (records and tagged unions)

```fate
form status
  case open
  case done

form user
  mark hide
  mark sole
  link name, like text
  link role, like text, fall 'member'
  link age, like number, need false
  task greet
    take self
    like text
    back 'hi, {self.name}'
```

- `link` declares named fields (constructed with `make <form>` over stacked `bind <field>, <val>` lines, never comma-chained `bind`s or `make(...)`). `slot` declares positional fields (`make point, 3, 4`).
- Returning a constructed record indents `make <form>` beneath `back`, then indents `bind` beneath `make <form>` (never `back make <form>` with indented `bind` directly below).
- `case` defines sum-type variants. Construct by variant name (`make open`, or `make circle` with stacked `bind radius, 2`), never `make status`. A single-type `case full` / `like text` uses field name `value`.
- Variant tag field defaults to `form` (`u.form`), overridable via `mark tag, name kind`.
- `like <parent>` extends a form (`bind` pins inherited fields, `link` adds new ones).
- Methods are `task` blocks indented inside `form` with `take self` as the first input. Call via `u.greet()` or `greet(u)`.
- `mark` options on `form`: `text`, `prop`, `hold`, `shared`, `tag`, `deprecated`, `sole`, `hide`, `ext`, `simp`, `twin`, `flow`.

### Tasks, calls, and pipelines

```fate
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

- `take` declares named inputs (optional default via `fall <val>`, or trailing `mark rest` on a `like list` parameter for variadics with call-site `rest xs`). `slot` declares positional-only inputs.
- Standalone `like <type>` declares the return type (omit for `void`).
- Use positional `foo(a, b)` for clear 1-2 arg calls and stacked `bind <param>, <value>` lines for 3+ arguments or ambiguous flags.
- Overloading is allowed by parameter count or types within a module. Two identical signatures in one file fail as `duplicate-definition`.
- First-class tasks: parameter type uses nested `like task` (`take`..., `like`, optional `mark async`). Pass bare name `double` for the task value, `double()` for a zero-arg call.
- Chaining via `link` under a call threads the previous result as the first argument of the next task.
- `mark` options on `task`: `async`, `private`, `pure`, `total`, `partial`, `roam`, `open`, `unsafe`, `deprecated`, `worker`, `simp`, `twin`.

### Variables, constants, and paths

- `firm tax, 2` declares an immutable binding (top-level module constant or local constant). Top-level `firm` constants made from constants fold at compile time.
- `flex total, 0` declares a mutable local binding, and `save total, 1` reassigns an existing `flex` binding (even inside `case`/`miss` branches, never shadowing). A never-read `save` within 1 edit distance of a read local fails as `stray-save`.
- `.` traverses fields, methods, and indices: `user.email`, `config.host.port`, `items.0`, `items.{idx}` (while `/` stays for import paths, file paths, globs, URL routes, and math division). Literal indices never use braces (`items.0`, not `items.{0}`).
- `make hash` initializes map entries with indented `save <key>, <value>` lines (these write map keys, never local variables).

### Pattern matching (`sift`)

```fate
sift item.state
  case open
    back '[ ] {item.title}'
  case done
    back '[x] {item.title}'
```

- Exhaustive on variant forms, `unknown`/`dynamic` (requires `miss`), and caught exceptions.
- Bind variant fields at the top of a `case` arm with `take <field>` or `take <field>, name <alias>`.
- Value expression form: `back sift s` or `firm x, sift s` with one expression per arm.
- Nested patterns and match guards are not supported yet. Nest another `sift` or `case` inside the arm.

### Branching (`case` and `fork`)

```fate
# Single-branch conditional
case is-above(score, 90)
  log 'high score'

# Multi-branch conditional
fork
  case is-minimum(score, 90)
    back 'A'
  case is-minimum(score, 80)
    back 'B'
  miss
    back 'C'
```

- Single `if` uses `case <bool-expr>` with indented body statements.
- Multi-branch `if` / `else if` / `else` uses `fork` with `case <bool-expr>` arms and optional `miss` (mandatory in value expression position under `back`, `firm`, `flex`, or `save`).
- Conditions require type `boolean`. Write flat variadic `and` / `or` blocks rather than right-nested staircases.

### Loops (`walk`)

```fate
walk items
  take value
  take index

  case is-below(value, 0)
    turn next

  case is-above(value, 100)
    halt
```

- **List loop**: `walk <list>` with `take <item>` and optional `take <index>`.
- **Range loop**: `walk size` with `take <i>`, `bind base, 0`, `bind head, n` (exclusive), optional `bind step, -1` (`0` refused), and `hook next`.
- **Condition loop**: `walk case, <cond>` with optional `hold <inv>` loop invariant and `fall <measure>` termination variant.
- **Control and labels**: `turn next` (continue), bare `halt` (break). Label an outer loop with `walk rows, name outer` and jump via `halt, name outer` or `turn next, name outer`.

### Exceptions (`mold`, `halt`, `mark unsafe`, `halt take`)

```fate
load @fate/base/exception
  find excess

mold port-excess, like excess
  bind note, 'Port out of range'
  bind thing, 'port'

task parse-port
  take raw, like number
  like number
  halt port-excess

  case is-above(raw, 65535)
    halt port-excess
      bind limit, 65535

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
        back problem.link.limit
```

- `mold <name>, like <parent>` defines a typed exception form, and `halt <form>` raises it.
- Top-level `halt <form>` on a task signature enforces a raise bound over the call graph. Omitting `halt` lets the compiler infer the exact raise set.
- Guard block: `fork` with `mark unsafe` as its first line, followed immediately by `halt take` and `take <var>`. `sift` matches caught exceptions exhaustively by exact form identity (`kind`). Inside a `sift` arm, access exception fields via `problem.link.<field>` and envelope fields via `problem.note`, `problem.form`, `problem.code`, `problem.host`, `problem.time`.
- `halt kink` (or `halt kink, problem`) rethrows caught exceptions unchanged. Uncatchable stops (`__FateStop`/panics on integer overflow or unguarded OOB) always bypass `halt take`.

### Async (`mark async`, `wait`, `tick`) and Effects (`mask`, `need`)

- Mark async tasks with `mark async` (spreads up call graphs automatically). Calls to Fate `mark async` tasks await automatically.
- Unmarked host module calls returning promises require `wait fs.read-file(p)` (or `mark async` under `bind <alias>, name '<spec>'` / `find <fn>`).
- `tick f(x)` in statement position spawns without waiting. In value position it requires `load @fate/base/task` (`find spawn`) and returns a job handle (`h.wait()`).
- Declare typed effects with `mask <name>` and require them on tasks with `need <mask>` (or `mark pure` for effect-free tasks).

### Modules (`load`, `find`, `bear`)

- `load @fate/base/list` with indented `find length` and `find get, name list-get` (never `find X as Y`).
- Module path lookup order for `./foo` or `@scope/pkg/foo`: `code/foo.fate`, `code/foo/base.fate`, `code/foo/note.fate`, then same at package root (override with `base <root-subdir>` under `load`).
- `bear ./sub` or `bear <symbol>` re-exports public symbols.
- `mark private` restricts tasks to their declaring file (and package `test/` files).

### Compile-time templates (`tree`, `fuse`)

```fate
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
- Expansion runs on CST before milling and is unhygienic: pick distinct internal `firm`/`flex` names inside templates.

## Naming and emitted target casing

All Fate identifiers, files, and directories use full English `kebab-case` with zero abbreviations (`fate lint` checks `L001`). Tasks use verbs, forms use nouns, and exceptions never carry `-error`.

| Fate name | TypeScript | Rust | Swift | Kotlin |
| --- | --- | --- | --- | --- |
| `task fits-in-page` | `fitsInPage` | `fits_in_page` | `fitsInPage` | `fitsInPage` |
| `form command-flag` | `CommandFlag` | `CommandFlag` | `CommandFlag` | `CommandFlag` |
| `firm max-size` | `maxSize` | `MODULE_MAX_SIZE` | `maxSize` | `maxSize` |
| reserved word `match` | `match` | `match_` | `match` | `match` |

## Top 15 syntax gotchas

1. **Comma inside nested calls**: `add double n, 1` parses as `add(double(n, 1))`. Write `add(double(n), 1)` or stack children.
2. **`add` on text fails**: `add(a, b)` is numeric/mask-only. Concatenate text with `'{a}{b}'`.
3. **Import alias uses `name`, not `as`**: `find get as x` fails. Write `find get, name x`.
4. **`save` updates `flex` and does not shadow**: `save x, 2` inside `case`/`miss`/`walk` overwrites an outer `flex x`. Use a new `firm` or `flex` name for a branch-local variable.
5. **Stacked `bind` and `back` / `make` layout**: never comma-chain 2+ `bind`s on one line (`make foo, bind a, 1, bind b, 2`) and never indent `bind` directly under `back make foo`. Stack `make foo` under `back` and `bind` lines under `make foo`.
6. **Value-position `fork`**: under `back`, `firm`, `flex`, or `save`, each arm holds one expression only and `miss` is required.
7. **Task value vs zero-arg call**: `foo` passes the task function itself. `foo()` calls it with zero arguments.
8. **Value head words as names**: locals or fields named `text`, `code`, `read`, `make`, `bind`, `link`, `wait`, `hook`, `term` require explicit `read <name>` or `bind <name>, <val>`.
9. **`make hash` entries use `save`, not `bind`**: `make hash` children are `save key, value` (populating the map without creating locals).
10. **`bind` vs `slot` construction**: `form` fields declared with `link` reject positional `make`, and `slot` fields reject named `bind`.
11. **`walk size` upper bound and step**: `bind head` is exclusive, and `bind step, 0` is refused.
12. **Construct variants by case name**: write `make circle` with `bind radius, 2`, never `make shape`.
13. **Value-position `tick`**: `firm h, tick f()` requires `load @fate/base/task` with `find spawn`, awaited via `h.wait()`.
14. **Numeric literals cannot receive methods**: write `subtract(24, x)` or `add(n, 1)`, never `24.subtract(x)`.
15. **Exact `sift` field binding uses `take`**: bind variant fields with `take <field>` or `take <field>, name <alias>`, matching declared field names exactly.
