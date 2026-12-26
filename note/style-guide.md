# Fate Style Guide

This guide defines the conventions for writing clean, readable Fate 4.0+ code for both human engineers and coding agents. Follow these rules alongside [syntax.md](./syntax.md) and [applications.md](./applications.md).

## Declarative DSLs first

Fate provides built-in declarative dialects for CLIs, HTTP routes, HTML and native UI, stylesheets, templates, parsers, and serializers. Always use the declarative form instead of writing imperative dispatch loops or string concatenation.

| Need | Write in Fate | Avoid |
| --- | --- | --- |
| CLI commands and `--help` | `hook`, `slot`, `take` with `#` doc comments | Manual `argv` loops or custom usage printers |
| HTTP and REST endpoints | `hook /path` with `task post`, `patch`, `delete` | Chains of path-string conditionals |
| HTML and native UI | `view` blocks with reactive signals | Raw HTML string concatenation |
| Component styling | `look` DSL (`code/style/look.fate`) with `tone` and `tint` | Inline `<style>` strings or raw CSS templates |
| Repeated declarations | Compile-time `tree` and `fuse` templates | Copy-pasted functions or route boilerplate |
| Structured text or binary formats | Single-grammar `mine` and `mint` mills | Ad-hoc regex splitting or character loops |
| Code, markup, or binary output | `lace` (`mark layout` / `mark bytes`) | String-join loops or ad-hoc byte builders |

## Project layout

Keep every package layout uniform so tools and readers find files in one place:

- `deck.fate` is the only top-level `.fate` file in a project.
- `base/role.fate` holds optional custom role configuration (loaded automatically without a `role` entry in `deck.fate`, since concise `role code` is active by default).
- `code/` holds application modules, with `code/boot.fate` as the entry point.
- `code/style/` holds `look` stylesheets such as `code/style/look.fate` (excluded from `role code` via `miss @/code/style/**/*.fate`).
- `test/` holds `test '...'` suites mirroring the modules under `code/`.

```text
my-app/
  deck.fate
  base/
    role.fate
  code/
    boot.fate
    model.fate
    style/
      look.fate
  test/
    model.fate
```

## Breathing room and blank lines

Code is read far more often than it is written. Group statements into short logical paragraphs separated by blank lines:

- Separate setup, action, and assertions inside tests.
- Separate guard clauses and input validation from the main computation.
- Separate distinct phases inside a task (loading state, mutating, persisting, returning).
- Leave one blank line after any multi-line block before the next sibling statement.
- Never write 30 or more unbroken dense lines without whitespace grouping.

`fate format` reinforces this rhythm automatically. Inside a `task`, `form`, `mask`, or `rule`, `fate format` keeps signature items (`suit`, `take`, `like`, `mark`, `need`) tight with zero blank lines between them, inlines a single plain unannotated first-child `mark` on the declaration head when it fits within `88` columns, and separates the signature from contracts (`lead`, `land`, `hold`, `fall`) and executable body work with one blank line. Inside bodies, it wraps code at `88` columns and prose comments as joined paragraphs at `64` columns (with a `32`-column floor), inserts a blank `#` line before bulleted or numbered lists inside comment blocks, caps consecutive blank lines at `1`, stacks `make` records with `2` or more named `bind` fields while keeping single-field `make` inline, never emits parenthesized `make(...)`, formats flat variadic `or` and `and` blocks with every operand aligned vertically beneath the operator, separates `sift` arms at `6` or more code lines, and keeps a blank line between top-level declarations and `test` blocks.

## Bindings, types, and Fate 4.0+ syntax

Use Fate 4.0+ bindings and declarative structures everywhere:

- `firm` declares an immutable local binding and `flex` declares a mutable binding updated later with `save`.
- `suit` declares a type parameter inside `task`, `form`, `mask`, or `rule` signatures.
- `mark hide` marks a private `form` whose constructor is restricted to its declaring file, and `mark private` marks a private `task`. Place every declaration `mark` before `take` and `like`.
- Prefer receiver methods (`items.push(item)`, `items.get(index)`, `items.length`, `text.trim()`, `map.has(key)`, `map.get(key)`) over free-function equivalents.
- Write open constructor calls `make <name>, ...` or stacked `make <name>` over `bind` fields, never parenthesized `make(...)` or comma-chained `bind`s. Never indent `bind` directly under `back make <form>`: put `make <form>` on its own indented line beneath `back`.
- Write `#` comments for documentation instead of `note '...'` statements. Always put a blank `#` line between preceding prose and any bulleted or numbered list inside a comment block.
- Write flat variadic `or` and `and` blocks instead of right-nested staircases:

```fate
# Clean: flat variadic `or` block
case
  or
    is-equal(status, 200)
    is-equal(status, 201)
    is-equal(status, 204)

  back true
```

- Write multi-line strings as indented `text` blocks (or `role fate` blocks for embedded Fate code), never as single-line `'...\n...'` strings.
- Keep `.fate` files 100% pure Fate: bind platform syscalls through `bind <alias>, name '<spec>'` backed by thin `native/<target>/runtime/*.{ts,rs,swift,kt}` shims rather than embedding host-language code inside `.fate` modules.

## Style and structural lint rules

`fate lint --fix` automates safe structural hygiene before `fate format`:

| Code | Rule | `--fix` | Purpose |
| --- | --- | --- | --- |
| `L056` | `no-escaped-code-blob` | Yes | Converts clean non-interpolated `\n`-escaped multi-line strings into indented `text` or `role fate` blocks |
| `L057` | `mark-order` | Yes | Hoists late declaration `mark` children to child `0` while verifying milled equivalence |
| `L058` | `no-parenthesized-make` | Yes | Unwraps `make(...)` and fixes `make <name>(...)` to open `make <name>, ...` or stacked `make` |
| `L059` | `no-note-comment` | Yes | Converts non-grammar `note '...'` doc statements into `#` comments |
| `L060` | `dense-statement-run` | No | Warns on `30` or more consecutive non-blank code lines in a `task` or `test` body |
| `L061` | `no-crammed-role-block` | Yes | Expands crammed single-line multi-statement `role` blocks into readable indented blocks |
| `L062` | `flat-boolean-chain` | Yes | Flattens nested `or` and `and` staircases into flat variadic `or` and `and` blocks while preserving short-circuit order |

## Focused tasks and focused tests

Keep every `task` and `test '...'` block short and single-purpose.

- Give each task one clear responsibility. Extract field validation, payload construction, or formatting into small named helpers instead of nesting five layers deep.
- Give each `test '...'` block one clear behavior. Split multi-scenario integration suites into focused tests backed by small shared fixture helpers.
- Avoid 80-line monolithic tests that mix unrelated scenarios under one heading. When a single assertion fails, the test name points directly to the broken behavior.

## Clear human names

Use full, readable English `kebab-case` words for every binding, parameter, form, and task with zero abbreviations (`configuration`, `directory`, `environment`, `position`, `sequence`, `rune` instead of `char`).

| Prefer | Avoid |
| --- | --- |
| `health-response`, `created-todo`, `filtered-items` | `r-health`, `r-c1`, `j-filt` |
| `store-path`, `priority-label`, `status-order` | `db-p`, `ptext`, `sr` |
| `left-due`, `right-due`, `title-order` | `ld`, `rd`, `tr` |
| `delete-response`, `options-response`, `query-params` | `r-del2`, `r-opt`, `q-map` |
| `line`, `payload`, `project-name` | `ln`, `p1-mid`, `prj` |

Reserve short names only for obvious loop indices (`at`, `index`) or math coordinates (`x`, `y`).

## Named arguments (`bind`) for non-obvious calls

Use explicit named `bind <param>, <value>` arguments whenever a call takes more than two arguments, or whenever a one- or two-argument call passes a value whose role is not immediately obvious at the call site.

- **Three or more arguments**: always name every argument with `bind <param>, <value>` matching the callee's `take` parameter names.
- **One or two arguments**: keep calls positional when the meaning is obvious (`add(1, 2)`, `is-equal(left, right)`, `items.push(item)`, `items.get(index)`, `make-world(16, 16)`).
- **Ambiguous one- or two-argument calls**: use `bind` whenever a bare literal hides its meaning, such as boolean flags (`with-wrap`), magic numbers (`clamp-context-start`), or empty-string fallbacks (`safe-as-text`, `collect-files`).

Avoid opaque stacks of positional flags and defaults:

```fate
# Avoid: positional booleans, magic numbers, and empty-string defaults
firm miss-outcome
  execute-seek 'NO_SUCH_NEEDLE_XYZ'
    single-path(root)
    true
    false
    false
    false
    false
    'fate'
    0
    0
    true

firm bounded, with-wrap(toroidal, false)
```

Spell out each parameter with `bind` so a reader understands the call without jumping to the definition:

```fate
# Clean: every option and flag is self-documenting at the call site
firm miss-outcome
  execute-seek
    bind pattern, 'NO_SUCH_NEEDLE_XYZ'
    bind paths, single-path(root)
    bind fixed, true
    bind ignore-case, false
    bind invert, false
    bind count, false
    bind files, false
    bind extension, 'fate'
    bind context, 0
    bind max-count, 0
    bind line-numbers, true

firm bounded
  with-wrap
    bind rules, toroidal
    bind wrap, false
```

## Readable READMEs

Write project READMEs for someone opening the repository for the first time:

- Start with a one-sentence description of what the project does.
- Write plain-English feature bullets without walls of inline code or parenthetical symbol dumps.
- Include a short project layout section listing the key files and what each one owns.
- Provide copyable, verified commands (`fate develop`, `fate check`, `fate format --check`, `fate lint`, `fate prove`, `fate test`).

## Dense vs clean

Avoid stacking cryptic names and unrelated checks into one dense block:

```fate
# Dense: cryptic names, no grouping, multiple scenarios crammed together
test 'api works'
  firm db, sample-store-file()
  firm st, load-store(db)
  firm srv, start-test-server(bridge-handler(st, build-web-server(st)))
  firm base, 'http://127.0.0.1:{srv.port}'
  firm r1, http-send('GET', '{base}/health', '')
  want is-equal(r1.status, 200)
  firm j1, json-read-doc(r1.body)
  want json-bool(j1, 'ok')
  firm r2, http-send('POST', '{base}/api/todos', 'not-json')
  want is-equal(r2.status, 400)
  firm r3, http-send('POST', '{base}/api/todos', '{"title":"Ship"}')
  want is-equal(r3.status, 201)
  firm r4, http-send('DELETE', '{base}/health', '')
  want is-equal(r4.status, 405)
  stop-test-server(srv)
```

Split scenarios into focused tests backed by a small fixture helper, use plain human names, and separate setup, action, and assertions with blank lines:

```fate
# Clean: shared fixture, focused tests, readable names, named arguments, logical spacing
test 'health check returns ok and rejects malformed create payloads'
  firm live, open-live-server()

  firm health-response
    http-send
      bind method, 'GET'
      bind url, '{live.base-url}/health'
      bind body, ''

  firm health-body, json-read-doc(health-response.body)

  want is-equal(health-response.status, 200)
  want json-bool(health-body, 'ok')

  firm bad-json-response
    http-send
      bind method, 'POST'
      bind url, '{live.base-url}/api/todos'
      bind body, 'not-json'

  want is-equal(bad-json-response.status, 400)
  want is-equal(close-live-server(live), '')

test 'unsupported HTTP methods return 405'
  firm live, open-live-server()

  firm method-response
    http-send
      bind method, 'DELETE'
      bind url, '{live.base-url}/health'
      bind body, ''

  want is-equal(method-response.status, 405)
  want is-equal(close-live-server(live), '')
```
