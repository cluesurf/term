# Term Parsers, Dialects, and Cursors

Choose between compiler dialects (`role.term` and built-in mills over `.term` ASTs), `@term/grammar` runtime parsers (compiled `mine.term` grammars or interpreted PEG `note` / `latex`), hand-written `@term/grammar/feed` text/byte cursors, and structured data serialization (`tree/code` and `term convert`).

## Dialect Routing (`role.term`)

Place `role.term` beside `deck.term` (or at `base/role.term`, or wherever `deck.term` specifies `role <path>`). Rules evaluate top to bottom (first match wins) and scope strictly per package.

```term
role host
  mark concise
  take @/code/data/**/*.term

role code
  take @/code/**/*.term
    miss @/code/data/**/*.term
```

Seven valid roles (`book` currently reads as `code`):

| role | dialect and behavior |
| --- | --- |
| `code` | Standard Term code (the default when unmatched) |
| `host` | Data files (only `host`, `list`, `mesh`, `tree`, `fuse`) |
| `view` | Sandboxed documents (only top-level `load`, `host`, `find`, `view`, never functions) |
| `site` | Code whose top-level `hook /path` entries define URL routes |
| `call` | Code whose top-level `hook <cmd>` entries define CLI commands |
| `mill` | Dialect `mine.term` and `mint.term` definitions checked without codegen |
| `book` | Documentation files (currently parsed as `code`) |

Each rule accepts `take <glob>` (`@` means package root), `miss <glob>` under `take`, and `mark concise`. Under `role host / mark concise`, omit leading `host` keywords on records. Under `role code / mark concise`, form constructions and calls accept bare field labels instead of `make ... / bind ...`, except eight built-in literal or structure head words (`text`, `code`, `read`, `make`, `bind`, `link`, `wait`, `hook`) where explicit `bind` disambiguates fields such as `bind text, '<value>'`. Unrecognized role names fail build immediately. Because `term convert` does not yet consult `role.term`, concise data files fail convert with `"..." is not data` while `term build` succeeds.

Inline math/unit scopes work inside ordinary `code` via `role note, <expr>`, balanced `role note(...)`, an indented `role note` block, or by importing `note` directly:

```term
load @term/grammar/text/note
  find note

task check-rate
  take x, like number
  like boolean
  save q, note 20MB/s
  back note 0 < x < 10 and x != 5
```

Unregistered unit symbols (such as `20mb/s`) fail at compile time with `` `mb` is not a registered unit ``.

## Build-Time Mills (`mine.term`, `mint.term`, `base.term` under `role mill`)

Build-time mills inspect the `.term` AST (after `tree`/`fuse` expansion, never raw characters) and construct compiler AST forms. Mills are currently built into the compiler binary (third-party packages cannot register custom mills yet), and `role mill` type-checks grammar references without code generation:

```term
mine role
  mine term, term role
    mine term
      site name
    mine list
      mine any
        mine form, like role-mark
          site mark
        mine form, like role-take
          site take

mint role-take, like deck-take
  case glob
    site glob
  case miss, mint role-miss
    site miss
  hook make
    make deck-take
      bind glob, read glob
      bind miss, read miss

mill role
  bind mine, load ./mine
  bind mint, load ./mint
```

Mill syntax reminders:
- Spaces nest tree children (`time made 'a'` builds three nested levels), whereas commas pop one indentation level.
- `mine` keywords are `mine term, term <w>`, `mine term`, `mine text`, `mine code`, `mine path`, `mine list`, `mine any`, `mine maybe`, `mine form, like <rule>`, `mine node`, and `site <var>`.
- `mint` keywords are `mint <rule>, like <form>`, `case <site>`, `case <site>, mint <subrule>`, and `hook make / make <form> / bind ...`. Duplicate rule names within one role are rejected.

## `@term/grammar` Shipped Readers and Compiled `mine.term` Grammars

Link `@term/grammar` in `deck.term` to use shipped pure-Term readers or compile feed grammars.

| format | import path | capabilities |
| --- | --- | --- |
| Cursor and writer | `@term/grammar/feed` | `feed-cursor`, `text-cursor`, streaming cursors, `make-writer` |
| JSON | `@term/grammar/text/json/code` | `read-json`, `read-json-stream`, `write-json` |
| Hex | `@term/grammar/text/hex/code` | Read and write |
| Math and units | `@term/grammar/text/note/read` | Interpreted packrat PEG `make-mine-engine` reader |
| LaTeX math | `@term/grammar/text/latex/read` | Precompiled rule reader |
| ANSI escapes | `@term/grammar/text/ansi/code` | Write only |
| Gzip framing | `@term/grammar/blob/gzip/code` | Header/trailer read and write (no DEFLATE yet) |
| PDF 1.7 | `@term/grammar/blob/pdf/1.7/object/code`, `.../code` | Objects read/write, content operators write |
| OpenType tables | `@term/grammar/blob/font/otf/table/<t>/code` | `read-otf-<t>-table` / `write-otf-<t>-table` for `head`, `hhea`, `maxp`, `os2`, `cmap`, `loca`, `glyf` + `shared/code` (`read-u16`, `read-u32`, `write-u16`, `write-u32`) |

### Compiling a Feed Grammar (`mine.term` outside `role mill`)

Any file named `mine.term` outside `role mill` containing `feed-rule` declarations compiles into `@term/grammar/feed` `.term` tasks (`mine version` compiles to `read-version`). The compiler infers the substrate automatically from rule words (`byte`, `int`, `bytes` -> `feed-cursor`, whereas `char`, `text`, `range` -> `text-cursor`). Grammar rules using neither fail the build.

```term
load ./code
  find version-number
  find digits-text

mine version
  mine form, form digits
    send major
  mine char, '.'
  mine form, form digits
    send minor
  mine value
    make version-number
      bind major, digits-text(major)
      bind minor, digits-text(minor)

mine digits
  mine list
    mine range
      bind base, '0'
      bind head, '9'
```

Critical execution rules for `@term/grammar` grammars:
- Compiled `mine.term` parsers dispatch `mine any` deterministically on **1-character `first-of` lookahead without backtracking**. By contrast, the interpreted packrat PEG engine (`mine-text.term`, used by `@term/grammar/text/note/read`) tries ordered choices with memoization.
- Compiled `mine.term` grammars accept **only `mine byte`** inside `mine until`.
- Runtime feed grammars invoke other rules with `mine form, form <rule>` (not `like`) and bind captures with `send <name>` (not `site`).
- Additional feed-grammar constructs include `mine value` (Term expression, defaulting to the last `send`), `mine list` (optional `bind count, read <n>`), `mine mark` (`bind width`), `mine maybe` (optional `test` guard), `mine not` (zero-width negative lookahead), `mine char` / `mine text` / `mine range` (`bind base`, `bind head`), `bind <name>` over bare `mine text` (span capture), `check <op>` (`bind start`, `bind front` -> `maybe`), `mine let, name <v>`, and `start <param>`.
- Compiled `mine.term` outputs directly into `host/<path>.ts`, and Term modules cannot import `read-*` from a `mine.term` directly yet (call from host code or write cursor tasks directly). No `mine case`, `mine skip`, `mine bits`, or `mint` writer codegen exists yet, and `mine at` is dropped.

## Hand-Written Text and Binary Cursors (`@term/grammar/feed`)

All `@term/grammar` readers share mutable cursor structs storing their position in a one-element `list` (so mutations survive across value-copy backends like Rust and Swift without violating Term's `lost-writes` check).

### Text Cursors

Construct text cursors with `make-text-cursor(input: text)` or `make-streaming-text-cursor(pull: task () -> maybe text)` (which drops consumed prefixes past `65536` characters). Read and inspect via `peek-text-cursor(c) -> text` (`''` at EOF), `peek-text-cursor-code(c) -> number` (Unicode code point, `-1` at EOF), `read-text-cursor(c) -> text`, `is-text-cursor-at-end(c) -> boolean`, and `get-text-cursor-position(c) -> number` (Unicode code-point offset on every backend).

```term
save start, get-text-cursor-position(cursor)
save value, 0
walk test
  hook test
    and is-minimum(peek-text-cursor-code(cursor), 48)
      is-maximum(peek-text-cursor-code(cursor), 57)
  hold
    save digit, subtract(peek-text-cursor-code(cursor), 48)
    read-text-cursor cursor
    save value, add(multiply(value, 10), digit)
fork test, is-equal get-text-cursor-position(cursor), start
  hold
    halt 'expected a digit at {start}'
```

### Binary Cursors and Writers (`list u8`)

Create byte cursors with `make-cursor(bytes: list u8)` or `make-streaming-cursor(pull: task () -> maybe (list u8))` (which compacts consumed prefixes past `65536` bytes, raising `failure` on `seek` or `remaining`). Base cursor tasks are `read-byte`, `peek-byte`, `read-bytes(cursor, len)`, `skip(cursor, count)`, `seek(cursor, offset, base?) -> prior`, `remaining(cursor) -> number`, and `at-end(cursor) -> boolean`.

Read fixed-width integers via `read-int(cursor, width, make big|little, make signed|unsigned) -> number`, which folds bytes by `256` multiplication instead of 32-bit JS bit shifts so wide integers match across all backends. Build raw byte buffers with `make-writer()`, `write-byte(w, b)`, `write-bytes(w, bs)`, `write-int(w, value, width, make big|little)` (using floored `/ 256` division to preserve two's complement), and `to-bytes(w) -> list u8`.

Format switches use `fork test` + `is-equal` (never `sift` on raw numbers, because `sift` matches `form` cases only). Unknown binary layouts should return explicit fallback variants (such as `otf-cmap-format-unsupported`) rather than halting.

```term
save platform-id, read-u16(cursor)
save encoding-id, read-u16(cursor)
save offset, read-u32(cursor)
save prior, seek cursor, offset, table-start
save subtable, read-otf-cmap-subtable(cursor)
seek cursor, prior
```

`@term/grammar/feed` does not expose sub-byte bitfields (`read-bits`), UTF-8 decoding (`read-char`), or `read-float` yet.

## Structured Data, `tree/code`, and `term convert`

Data files permit five heads (`host`, `list`, `mesh`, `tree`, `fuse`) and six literals (integer, decimal, `'text'`, `true`, `false`, `void`). Duplicate keys outside `fuse` overrides fail.

| flag or option | behavior |
| --- | --- |
| `term convert [file]` | Auto-detects `tree/code` header and `.json` extension (reads stdin by default) and prints long `.term` data (also reads legacy `.tree` data files) |
| `--json`, `--keep` | Emits JSON converting `kebab-case` keys to `snake_case` (`--keep` preserves exact spellings) |
| `--pack`, `--lines` | Writes/reads compact one-line entries (`h(k,v)`, `l(k,...)`, `m(h(...))` for record streams) |
| `--tree`, `--trees` | `--tree` forces JSON input from non-`.json` paths or stdin while `--trees` preserves unexpanded `tree`/`fuse` |
| `--code`, `--canonical` | Encodes `tree/code` deduplicating key tables and interned strings (`--canonical` skips Zstandard for deterministic hashing) |
| `--check` | Validates data syntax without printing output (exits `1` on duplicate keys or syntax defects) |

`@term/application/http/code` provides `code-response(data)` and `code-of-request(request)` over `application/tree+code` with transparent Zstandard negotiation (`code-defect` on malformed payloads, `413` past 64 MiB unpacked).
