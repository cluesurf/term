# Term Syntax Specification

Every `.term` file parses with one indentation-tree parser that knows no language keywords. Dialects (`code`, `host`, `view`, `site`, `call`, `mill`, `book`) interpret the parsed tree through `mine`/`mint` grammars.

## Tree layout rules

Three rules turn characters into a tree:

1. **A space** nests the next word under the word before it.
2. **A comma** pops up one level so the next item becomes a sibling of the item before it. A comma never pops past the head of the line or out of parentheses `(...)`.
3. **2-space indentation** makes an indented line a child of the line above it.

Literals (`'...'`, `42`) and closed calls `f(a, b)` open no depth level, so a comma after one stays at the same depth.

```term
# These two forms parse to the exact same tree:
firm x, add(a, b)

firm x
  add
    a
    b
```

Inline call nesting rule: `add double n, 1` pops only `n`, parsing as `add(double(n, 1))`. Wrap the inner call in parentheses (`add(double(n), 1)`) or stack arguments on indented lines.

Comments start with `#` (full-line or trailing after two spaces).

## Concise default vs base syntax

Term has one AST with two spellings:

- **Concise spelling** is the default everywhere and omits words unambiguous by position (`text`, `code`, `read`, `call`, `send back`, `meet`, `hook`), plus supports named-label call/record shorthands and `list T` type shorthands.
- **Base spelling** (`mark base` inside `role code`) writes every tree node head explicitly and stays valid inside any file.

| Concise | Base longhand | Notes |
| --- | --- | --- |
| `'hello'` | `text 'hello'` | Single-quoted text literal |
| `42` | `code 42` | Number literal |
| `x`, `p.x` | `read x`, `read p.x` | Variable or field read |
| `add(a, b)` | `call add, read(a), read b` | Task call |
| `answer()` | `call answer` | Zero-arg call (`answer` bare is task value) |
| `greet(who).text` | `firm g, call greet, read who` then `read g.text` | Field read off call result |
| `back x` | `send back, read x` | Return from task |
| `and(a, b)`, `or(a, b)` | `meet and` / `meet or` with children | Short-circuiting boolean calls (variadic 2+ operands) |
| `wait fs.read-file(p)` | `call fs.read-file, read p` + indented `wait true` | Await unmarked host promise |
| `fork test, is-above(x, 0)` | `fork test` + indented `hook test` | Branch condition |
| `hold`, `miss` | `hook hold`, `hook miss` | Arm heads (`hook test` stays explicit, legacy `hook miss` still accepted) |
| `walk xs` + `take x` | `walk list, read xs` + `hook next` + `take site, name x` | List iteration |

### Labels and Zsh-style globs in `role.term`

Match file paths with Zsh-style globs in `role.term` (concise syntax is active by default, add `mark base` only to opt into legacy verbose spelling):

```term
role book
  take @/book/**/*.term
    miss @/book/**/(code|view)/**/*.term

role code
  take @/code/**/*.term
  take @/book/**/(code|view)/**/*.term
  take @/test/**/*.term
```

Zsh-style glob operators supported in `role.term` and `glob(...)`:

- `*` matches zero or more non-slash characters within a path segment
- `**` matches across path segments, and `**/` matches zero or more directory levels
- `?` matches one non-slash character
- `[abc]`, `[a-z]`, `[!abc]` match (or exclude) a single non-slash character class
- `(foo|bar)` matches alternatives and nests recursively `(a|(b|c))`, with wildcards inside `(*test|spec*)` and optional postfix quantifiers `?`, `*`, `+`
- Backslash escapes (`\*`, `\?`, `\(`, `\)`, `\|`, `\[`, `\]`, `\+`, `\\`) match metacharacters literally
- Curly braces `{` and `}` are plain literal characters in globs (not alternation), so they never conflict with Term interpolation

| Concise default | Base equivalent | Rule |
| --- | --- | --- |
| `gap height(3), width 4` | `call gap` with `bind height, 3` and `bind width, 4` | Parameter label |
| `tags 'a', 'b'` | `bind tags` with indented `make list, 'a', 'b'` | Multi-value label into `list T` field |
| `loud` | `bind loud, true` | Bare word sets boolean param unless local exists |
| `point x(0), y 0` | `make point` with `bind x, 0` and `bind y, 0` | Form name as head constructs record |
| `list text` | `like list, like text` | Type shorthand in `link`/`take`/`like` |

Built-in value head words (`term`, `text`, `code`, `read`, `make`, `bind`, `link`, `wait`, `hook`) are recognized first. To reference a variable or field named `text`, write `read text` or `bind text, <val>`.

## Literals, text scopes, and interpolation

| Syntax | Meaning | Type |
| --- | --- | --- |
| `'hello'` | Single-quoted text literal (escapes and `{expr}` interpolation) | `text` |
| `text Hello World` | Inline text scope to end of line (escapes and interpolation) | `text` |
| `text(Hello Wo(r)ld)` | Balanced-paren text scope (inner parens stay verbatim, escapes and interpolation) | `text` |
| `text` / `role text` + indented block | Multi-line dedented text block preserving blank lines and interpolation | `text` |
| `role typescript` / `role rust` / `role code` | Verbatim embedded-language block or `role code(...)` (zero escapes, zero interpolation) | `text` |
| `{name}`, `{p.x}`, `{add(a, 1)}` | Interpolation inside text (`{` before letter or whole int + `}`) | interpolated |
| `42`, `-7`, `0x1f`, `0b1010`, `0o17`, `0u03bb` | Whole integers (decimal, hex, binary, octal, Unicode scalar codepoint) | `number` |
| `1.5`, `-3.5` | IEEE-754 64-bit float | `float` |
| `true`, `false` | Booleans | `boolean` |
| `void` | Unit / no value | `void` |
| `term <word>` | Literal symbol word (used in grammars/templates) | `term` |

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

Literal JSON like `'{"a":1}'` needs no escape because `"` starts no interpolation. A bare whole number like `{3}` interpolates as `3`, so write `\{3\}` inside single-quoted text or use `pattern(...)` for regex quantifiers like `[0-9]{3}`.

### Verbatim blocks

Use `role typescript`, `role rust`, or `role code` (indented block or balanced `role code(...)`) when embedding host code with quotes, braces, or backslashes verbatim:

```term
bind read-dir-list
  take fs-mod, like dynamic
  take dir, like text
  like list, like text
  case node
    role typescript
      ((fs_, dir_) => { try { return fs_.readdirSync(dir_).map((x) => String(x)); } catch { return []; } })($fs-mod, $dir)
```

### Grammar literals

Grammar literals delegate parsing to declarative `mine`/`mint` mills under `@term/grammar/text/*`:

| Syntax | Grammar | Notes |
| --- | --- | --- |
| `math(x^2 + 2x + 1)` or `$x^2$` | `@term/grammar/text/math` | Math notation, Unicode symbols (`α`, `β`), `{expr}` interpolation, `\{...\}` set braces |
| `pattern([0-9]{2,4})` | `@term/grammar/text/pattern` | Regular expression preserving numeric quantifiers `{n}` / `{n,m}` alongside `{expr}` interpolation |
| `glob(**/*.(ts|js))` | `@term/grammar/text/glob` | Zsh-style path glob |
| `query(select * from users where id = {{user-id}})` | `@term/grammar/text/query` | Structured query literal |
| `schedule(0 9 * * 1-5)` | `@term/grammar/text/schedule` | Cron schedule literal |

There is no `decimal` literal or `like decimal` type. Exact base-10 arithmetic uses `big-decimal` from `@term/base/decimal`.

## Declarations and statements

### Forms (records and tagged unions)

```term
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

- `link` declares named fields (constructed via `make <form>` + `bind <field>, <val>`). `slot` declares positional fields (`make point, 3, 4`).
- `case` defines sum-type variants. Construct by variant name (`make open`, `make circle, bind radius, 2`), never `make status`. A single-type `case full` / `like text` uses field name `value` (accepts positional `make full, 'hi'` or `bind value, 'hi'`).
- Variant tag field defaults to `form` (`u.form`), overridable via `mark tag, name kind`.
- `like <parent>` extends a form (`bind` pins inherited fields, `link` adds new ones).
- Methods are `task` blocks indented inside `form` with `take self` as the first input. Call via `greet(u)` or `call u.greet`.
- `mark` options on `form`: `text`, `prop`, `hold`, `shared`, `tag`, `deprecated`, `sole`, `hide`, `ext`, `simp`, `twin`, `flow`.

### Tasks, calls, and pipelines

```term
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
- Named arguments use `bind <param>, <value>` directly under a call (`step-up` with `bind step, 10`).
- Overloading is allowed by parameter count or types within a module. Two identical signatures in one file fail as `duplicate-definition`.
- First-class tasks: parameter type uses nested `like task` (`take`..., `like`, optional `mark async`). Pass bare name `double` for the task value, `double()` for a zero-arg call.
- Chaining via `link` under a call threads the previous result as the first argument of the next task.
- `mark` options on `task`: `async`, `private`, `roam`, `open`, `unsafe`, `deprecated`, `worker`, `simp`, `twin`.

### Variables, constants, and paths

- `firm tax, 2` declares an immutable binding (top-level module constant or local constant). Top-level `firm` constants made from constants fold at compile time.
- `flex total, 0` declares a mutable local binding, and `save total, 1` reassigns an existing `flex` binding (even from inside `hold`/`miss` branches, never shadowing). A never-read `save` within 1 edit distance of a read local fails as `stray-save`.
- `.` traverses fields, methods, and indices: `user.email`, `config.host.port`, `items.0`, `items.{idx}` (while `/` stays for import paths, file paths, globs, URL routes, and math division). Literal indices never use braces (`items.0`, not `items.{0}`).
- `make hash` initializes map entries with `save <key>, <value>` lines (these write map keys, never local variables).

### Pattern matching (`sift`)

```term
sift item.state
  case open
    back '[ ] {item.title}'
  case done
    back '[x] {item.title}'
```

- Exhaustive on variant forms, `unknown`/`dynamic` (must include `miss`), and caught exceptions. `text` (`case foo`) and `boolean` (`case true`) do not enforce exhaustiveness checks.
- Value expression form: `back sift s` or `firm x, sift s` with one expression per arm.
- `link` at the top of a variant arm: if ALL `link <name>` lines match declared fields of that case, only those fields are bound in scope. If ANY `link <name>` is not a declared field, ALL fields are renamed positionally in declaration order.
- Nested patterns and match guards are not supported yet. Nest another `sift` or `fork test` inside the arm.

### Branching (`fork test`)

```term
fork test
  hook test, is-minimum(score, 90)
  hold
    back 'A'
  hook test, is-minimum(score, 80)
  hold
    back 'B'
  miss
    back 'C'
```

- Single-condition form: `fork test, <bool-expr>` followed by `hold` and optional `miss`. Condition must have type `boolean`.
- Value expression form (`back` / `firm` / `flex` / `save`): each arm holds exactly one expression, and `miss` is mandatory.
- Multi-branch conditions always write `hook test`.

### Loops (`walk`)

```term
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

```term
load @term/base/exception
  find excess

form port-excess
  like excess
    bind note, 'Port out of range'
    bind thing, 'port'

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
        back problem.link.limit
```

- `halt <form>` raises a checked exception (`halt <text>` raises `failure`).
- Top-level `halt <form>` on a task signature enforces a raise bound over the call graph. Omitting `halt` lets the compiler infer the exact raise set.
- Guard block: `fork` with `mark unsafe` as its first line, followed immediately by `halt take` and `take <var>`. `sift` matches caught exceptions exhaustively by exact form identity (`kind`). Inside a `sift` arm, access exception-specific fields via `problem.link.<field>` and envelope fields via `problem.note`, `problem.form`, `problem.code`, `problem.host`, `problem.time`.
- `halt kink` (or `halt kink, problem`) rethrows caught exceptions unchanged. Uncatchable stops (`__TermStop`/panics on integer overflow or OOB when unguarded) always bypass `halt take`.

### Async (`mark async`, `wait`, `tick`)

- Mark async tasks with `mark async` (spreads up call graphs automatically). Calls to Term `mark async` tasks await automatically with nothing written.
- Unmarked host module calls returning promises require `wait fs.read-file(p)` (or `mark async` under `dock load` / `load <mod>` / `find <fn>`).
- `tick f(x)` in statement position fires and forgets without making the caller async or propagating exceptions.
- `tick f(x)` in value position requires `load @term/base/task` (`find spawn`) and returns a job handle (`h.wait()` awaits result and surfaces exceptions). `gather` runs a list of async closures concurrently with sibling cancellation on error.

### Modules (`load`, `find`, `bear`)

- `load @term/base/list` with indented `find length` and `find get, name list-get` (never `find X as Y`).
- Module path lookup order for `./foo` or `@scope/pkg/foo`: `code/foo.term`, `code/foo/base.term`, `code/foo/note.term`, then same at package root (override with `base <root-subdir>` under `load`).
- `bear ./sub` re-exports `./sub`'s public symbols.
- `mark private` restricts tasks to their declaring file (and package `test/` files).

### Compile-time templates (`tree`, `fuse`)

```term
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
- Unroll compile-time enumerations with `walk list, read <enum>` over a `firm` of `term` entries, or dynamic dispatch `fuse read <param>`.
- Expansion runs on CST before milling and is unhygienic: pick distinct internal `firm`/`flex` names inside templates.

## Naming and emitted target casing

All Term identifiers, files, and directories use `kebab-case` (`term lint` checks `L001`). Tasks use verbs (`make`, `read-file` without repeating the module prefix), forms use nouns, and exceptions never carry `-error`.

| Term name | TypeScript | Rust | Swift | Kotlin |
| --- | --- | --- | --- | --- |
| `task fits-in-page` | `fitsInPage` | `fits_in_page` | `fitsInPage` | `fitsInPage` |
| `form command-flag` | `CommandFlag` | `CommandFlag` | `CommandFlag` | `CommandFlag` |
| `firm max-size` | `maxSize` | `MODULE_MAX_SIZE` | `maxSize` | `maxSize` |
| reserved word `match` | `match` | `match_` | `match` | `match` |

## Top 15 syntax gotchas

1. **Comma inside nested calls**: `add double n, 1` parses as `add(double(n, 1))`. Write `add(double(n), 1)` or stack children.
2. **`add` on text fails**: `add(a, b)` is numeric/mask-only. Concatenate text with `'{a}{b}'`.
3. **Import alias uses `name`, not `as`**: `find get as x` fails. Write `find get, name x`.
4. **`save` updates `flex` and does not shadow**: `save x, 2` inside `hold`/`miss`/`walk` overwrites an outer `flex x`. Use a new `firm` or `flex` name for a branch-local variable.
5. **`sift` `link` typo trap**: if all `link` lines match fields, it filters fields. If even one `link` misspells a field name, Term silently treats ALL `link` lines as positional renames.
6. **Value-position `fork test`**: under `back`, `firm`, `flex`, or `save`, each arm holds one expression only and `miss` is required.
7. **Task value vs zero-arg call**: `foo` passes the task function itself. `foo()` calls it with zero arguments.
8. **Value head words as names**: locals or fields named `term`, `text`, `code`, `read`, `make`, `bind`, `link`, `wait`, `hook` require explicit `read <name>` or `bind <name>, <val>`.
9. **`make hash` entries use `save`, not `bind`**: `make hash` children are `save key, value` (which populate the map without creating local variables).
10. **`bind` vs `slot` construction**: `form` fields declared with `link` reject positional `make`, and `slot` fields reject named `bind`.
11. **`walk size` upper bound and step**: `bind head` is exclusive, and `bind step, 0` is refused.
12. **Construct variants by case name**: write `make circle, bind radius, 2`, never `make shape`.
13. **Value-position `tick`**: `firm h, tick f()` requires `load @term/base/task` with `find spawn`, awaited via `h.wait()`.
14. **Numeric literals cannot receive methods**: write `subtract(24, x)` or `add(n, 1)`, never `24.subtract(x)`.
15. **Multi-branch chains keep `hook test`**: `hold` and `miss` drop `hook`, while `else if` arms write `hook test`.
