# Term Style Guide

This guide defines the conventions for writing clean, readable Term code for both human engineers and AI coding agents. Follow these rules alongside [syntax.md](./syntax.md) and [applications.md](./applications.md).

## Declarative DSLs first

Term provides built-in declarative dialects for CLIs, HTTP routes, HTML and native UI, CSS, templates, and parsers. Always use the declarative form instead of writing imperative dispatch loops or string concatenation.

| Need | Write in Term | Avoid |
| --- | --- | --- |
| CLI commands and `--help` | `hook`, `slot`, `take` with `#` doc comments | Manual `argv` loops or custom `print-usage` tasks |
| HTTP and REST endpoints | `hook /path` with `task get`, `post`, `patch`, `delete` | Chains of `if path == ...` checks |
| HTML and native UI | `view` blocks with reactive signals | Raw HTML string concatenation |
| Component styling | `style` DSL (`code/style/look.term`) with `tone` and `face` | Inline `<style>` strings or raw CSS templates |
| Repeated declarations | Compile-time `tree` and `fuse` templates | Copy-pasted functions or route boilerplate |
| Structured text or binary formats | `mine` and `mint` grammars | Ad-hoc regex splitting over nested formats |

## Project layout

Keep every package layout uniform so tools and readers find files in one place:

- `deck.term` is the only top-level `.term` file in a project.
- `base/role.term` holds any optional custom role configuration (loaded automatically without a `role` entry in `deck.term`, since concise `role code` is active by default).
- `code/` holds application modules, with `code/boot.term` as the entry point.
- `code/style/` holds Look stylesheets such as `code/style/look.term` (excluded from `role code` via `miss @/code/style/**/*.term`).
- `test/` holds `test '...'` suites mirroring the modules under `code/`.

```text
my-app/
  deck.term
  base/
    role.term
  code/
    boot.term
    model.term
    style/
      look.term
  test/
    model.term
```

## Breathing room and blank lines

Code is read far more often than it is written. Group statements into short logical paragraphs separated by blank lines:

- Separate setup, action, and assertions inside tests.
- Separate guard clauses and input validation from the main computation.
- Separate distinct phases inside a task (loading state, mutating, persisting, returning).
- Never write 30 or more unbroken dense lines without whitespace grouping.

`term format` reinforces this rhythm automatically. Inside a `task`, `form`, `mask`, or `rule`, `term format` keeps signature items (`head`, `suit`, `take`, `free`, `like`, `mark`, `seat`) tight with zero blank lines between them, inlines a single plain unannotated first-child `mark` on the declaration head when it fits within `88` columns, and separates the signature from contracts (`have`, `must`, `down`) and executable body work with one blank line. Inside bodies, it wraps code at `88` columns and prose comments as joined paragraphs at `64` columns (with a `32`-column floor), inserts a blank `#` line before bulleted or numbered lists inside comment blocks, caps consecutive blank lines at `1`, stacks `make` records with `2` or more named `bind` fields while keeping single-field `make` inline, never emits parenthesized `make(...)`, formats flat variadic `or` and `and` blocks with every operand aligned vertically beneath the operator, inlines single-terminal `hold`/`miss` arms up to `64` columns, separates `sift` arms at `6` or more code lines, groups consecutive pure terminating guards while letting mutating `fork` blocks breathe, and keeps a blank line between top-level declarations and `test` blocks. Keeping tasks and tests short ensures the formatted file stays airy and scannable.

## Bindings, types, and modern syntax

Use modern Term bindings and declarative structures everywhere:

- `firm` declares an immutable local binding and `flex` declares a mutable binding updated later with `save`.
- `suit` declares a type parameter inside `task`, `form`, `mask`, or `rule` signatures.
- `mark hide` marks a private `form` whose constructor is restricted to its declaring file, and `mark private` marks a private `task`. Place every declaration `mark` before `take` and `like`.
- Write open constructor calls `make <name>, ...` or stacked `make <name>` over `bind` fields, never parenthesized `make(...)` or `make <name>(...)`.
- Write `#` comments for documentation instead of `note '...'` statements (leaving `load @term/grammar/text/note` grammar scopes untouched). Always put a blank `#` line between preceding prose and any bulleted or numbered list inside a comment block.
- Write flat variadic `or` and `and` blocks instead of right-nested staircases:

```term
# Clean: flat variadic `or` block
fork test
  or
    is-equal(status, 200)
    is-equal(status, 201)
    is-equal(status, 204)
  hold back true
```

- Write multi-line strings as indented `text` blocks (or `role term` blocks for embedded Term code), never as single-line `'...\n...'` strings.
- Write multi-statement host blocks inside `role typescript`, `role rust`, `role swift`, or `role kotlin` as clean 2-space indented multi-line code rather than cramming multiple statements onto one line:

```term
bind probe-url, take url, like text
  like number
  case node
    role typescript
      (await new Promise((done) => {
        const request = http.get({url});
        request.on("error", () => done(0))
      }))
```

## Style and structural lint rules

`term lint --fix` automates safe structural hygiene before `term format`:

| Code | Rule | `--fix` | Purpose |
| --- | --- | --- | --- |
| `L056` | `no-escaped-code-blob` | Yes | Converts clean non-interpolated `\n`-escaped multi-line strings into indented `text` or `role term` blocks (skipping `{expr}` interpolations, trailing-whitespace-sensitive lines, and binary escapes) |
| `L057` | `mark-order` | Yes | Hoists late declaration `mark` children to child `0` while verifying `program-of` milled equivalence and comment attachment |
| `L058` | `no-parenthesized-make` | Yes | Unwraps `make(...)` and fixes `make <name>(...)` to open `make <name>, ...` or stacked `make` |
| `L059` | `no-note-comment` | Yes | Converts non-grammar `note '...'` doc statements into `#` comments while leaving `load @term/grammar/text/note` untouched |
| `L060` | `dense-statement-run` | No | Warns on `30` or more consecutive non-blank code lines in a `task` or `test` body without inventing arbitrary blank lines |
| `L061` | `no-crammed-role-block` | Yes | Expands crammed single-line multi-statement `role <lang>` blocks into readable multi-line indented code while preserving exact `{slot}` placeholders |
| `L062` | `flat-boolean-chain` | Yes | Flattens nested `or` and `and` staircases into flat variadic `or` and `and` blocks while preserving exact left-to-right short-circuit order |

## Focused tasks and focused tests

Keep every `task` and `test '...'` block short and single-purpose.

- Give each task one clear responsibility. Extract field validation, payload construction, or formatting into small named helpers instead of nesting five layers deep.
- Give each `test '...'` block one clear behavior. Split multi-scenario integration suites into focused tests (for example: health and validation, create and filter with SSR escaping, update and delete lifecycle, HTML form actions, and CORS or error status codes) backed by small shared fixture helpers.
- Avoid 80-line monolithic tests that mix unrelated scenarios under one heading. When a single assertion fails, the test name should point directly to the broken behavior.

## Clear human names

Use full, readable kebab-case words for every binding, parameter, form, and task.

| Prefer | Avoid |
| --- | --- |
| `health-response`, `created-todo`, `filtered-items` | `r-health`, `r-c1`, `j-filt` |
| `store-path`, `priority-label`, `status-order` | `db-p`, `ptext`, `sr` |
| `left-due`, `right-due`, `title-order` | `ld`, `rd`, `tr` |
| `delete-response`, `options-response`, `query-params` | `r-del2`, `r-opt`, `q-map` |
| `line`, `payload`, `project-name` | `ln`, `p1-mid`, `prj` |

Reserve short names only for obvious loop indices (`at`, `index`) or math coordinates (`x`, `y`). Avoid prefixing every variable with type letters like `r-` or `j-` when a plain noun (`health-response`, `health-body`) reads like English.

## Named arguments (`bind`) for non-obvious calls

Use explicit named `bind <param>, <value>` arguments whenever a call takes more than two arguments, or whenever a one- or two-argument call passes a value whose role is not immediately obvious at the call site.

- **Three or more arguments**: always name every argument with `bind <param>, <value>` matching the callee's `take` parameter names.
- **One or two arguments**: keep calls positional when the meaning is obvious (`add(1, 2)`, `is-equal(left, right)`, `push(items, item)`, `get(items, index)`, `make-world(16, 16)`), where naming every parameter gets in the way.
- **Ambiguous one- or two-argument calls**: use `bind` whenever a bare literal hides its meaning, such as boolean flags (`with-wrap`), magic numbers (`clamp-context-start`), or empty-string fallbacks (`safe-as-text`, `collect-files`).

Avoid opaque stacks of positional flags and defaults:

```term
# Avoid: positional booleans, magic numbers, and empty-string defaults
firm miss-outcome
  execute-seek 'NO_SUCH_NEEDLE_XYZ'
    single-path(root)
    true
    false
    false
    false
    false
    'term'
    0
    0
    true

firm bounded, with-wrap(toroidal, false)
```

Spell out each parameter with `bind` so a reader understands the call without jumping to the definition:

```term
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
    bind extension, 'term'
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
- Provide copyable, verified commands (`term develop`, `term check`, `term format --check`, `term lint`, `term prove`, `term test`).

## Dense vs clean

Avoid stacking cryptic names and unrelated checks into one dense block:

```term
# Dense: cryptic names, no grouping, multiple scenarios crammed together
test 'api works'
  firm db, sample-store-file()
  firm st, load-store(db)
  firm srv, start-test-server(bridge-handler(st, build-web-server(st)))
  firm base, 'http://127.0.0.1:{srv.port}'
  firm r1, http-send('GET', '{base}/health', '')
  want hold, is-equal(r1.status, 200)
  firm j1, json-read-doc(r1.body)
  want hold, json-bool(j1, 'ok')
  firm r2, http-send('POST', '{base}/api/todos', 'not-json')
  want hold, is-equal(r2.status, 400)
  firm r3, http-send('POST', '{base}/api/todos', '{"title":"Ship"}')
  want hold, is-equal(r3.status, 201)
  firm r4, http-send('DELETE', '{base}/health', '')
  want hold, is-equal(r4.status, 405)
  stop-test-server(srv)
```

Split scenarios into focused tests backed by a small fixture helper, use plain human names, and separate setup, action, and assertions with blank lines:

```term
# Clean: shared fixture, focused tests, readable names, named arguments, logical spacing
test 'health check returns ok and rejects malformed create payloads'
  firm live, open-live-server()

  firm health-response
    http-send
      bind method, 'GET'
      bind url, '{live.base-url}/health'
      bind body, ''
  firm health-body, json-read-doc(health-response.body)

  want hold, is-equal(health-response.status, 200)
  want hold, json-bool(health-body, 'ok')

  firm bad-json-response
    http-send
      bind method, 'POST'
      bind url, '{live.base-url}/api/todos'
      bind body, 'not-json'
  want hold, is-equal(bad-json-response.status, 400)

  want hold, is-equal(close-live-server(live), '')

test 'unsupported HTTP methods return 405'
  firm live, open-live-server()

  firm method-response
    http-send
      bind method, 'DELETE'
      bind url, '{live.base-url}/health'
      bind body, ''
  want hold, is-equal(method-response.status, 405)

  want hold, is-equal(close-live-server(live), '')
```
