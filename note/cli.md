# Term CLI and Manifests Specification

`term` is a single native binary (zero Node.js required) implementing the Term 0.4.0 CLI. Status items stream to standard error while requested outputs, lists, converted payloads, and `--json` results stream cleanly to standard output.

## Manifests and project configuration

### `deck.term` (package manifest)

```term
deck @alice/tools
  head 'Small tools for Alice'
  mark '1.4.2'
  lock mit
  site 'https://github.com/alice/tools'
  mind 'Alice Example', base 'alice@example.com'
  make 'text'
  boot ./code/boot
  need @fate/code, mark '0.4.x'

  base bob, 'ghcr.io/bobs-place/term'
  link @alice/format, mark '0.2.x'
  link @bob/parse, mark '^1.2.0'
```

| Field | Purpose | Notes |
| --- | --- | --- |
| `deck <name>` | Package identity (`name` or `@scope/name`) | Publishing requires `@scope/name` unless `--registry` is passed |
| `mark <semver>` | Package version | Read by `publish`, `bump`, `install` |
| `boot <path>` | Default `term run` entry module | Defaults to `./code/boot` (`boot` task) |
| `line <dir>` | CLI command folder (`<dir>/base.term`) | Compiled on `term publish`, exposed via `term install -g` |
| `code <dir>` | Source folder (default `./code`) | `@scope/name/x` checks `<code-root>/x.term` before root |
| `role <path>` | Dialect map file | Defaults to `base/role.term`, then `role.term` |
| `link <pkg>, mark <range>` | Dependency + SemVer range | `@fate/base` is built into the compiler and needs no `link` |
| `need @fate/code, mark <range>` | Pinned Term toolchain constraint | Written by `term use <version>` |
| `base <scope>, <oci-url>` | Route one scope to a custom OCI registry | `base` under `mind` is author email |
| `host <oci-url>` | Group nested `link` entries under one OCI registry | Used for multi-dep custom registries |
| `head`, `lock`, `site`, `make`, `mind` | Description, license, repo URL, keywords, author | OCI Artifact v2 omits `mind` from signed manifests |
| `deck ./sub` | Workspace member directory | Discovered by `term test`, `term build`, `term install` |
| `case work` | Dev-only dependency group | Currently installs `host` groups inside `case work` |

Never declare `test ./test` in `deck.term` (`term test` auto-discovers `test/`, and `term lint` warns `L055` on redundant manifest fields). `term install`, `remove`, `bump`, and `use` rewrite `deck.term` in canonical order and drop comments.

### `role.term` (dialect mapping)

```term
role host
  take @/code/data/**/*.term

role code
  take @/code/**/*.term
    miss @/code/data/**/*.term
```

- Roles: `code` (default), `host` (data files), `view` (sandboxed UI documents), `site` (HTTP routes), `call` (CLI `hook` commands), `mill` (`mine`/`mint` grammars checked without emitting), `book` (docs, currently compiled as code).
- Rules match top-to-bottom (`take <glob>` includes, `miss <glob>` excludes, `@` is package root). First match wins.
- Concise syntax is the default everywhere. Add `mark base` under `role code` only to opt matched files into explicit verbose base spelling.

### `lock.term` (pinned lockfile)

```term
lock '1'

need @fate/code
  code '0.4.0'
  hash 'sha256:15b82c51ab61513e6c19e370ff4a57dda24309b2f270443fa7ded431821b8318'

deck @alice/tools
  code '0.1.0'
  hash 'sha256:...'
  site 'oci://ghcr.io/alice/tools'
  key 'ed25519:...'
```

Note the field split: `deck.term` uses `mark '<version>'` while `lock.term` uses `code '<version>'` plus SHA-256 manifest digest and Ed25519 signing key. Commit `lock.term` to git.

### `boot.term` (bootstrap release pin)

Used at the Term toolchain root to pin the verified stage0 compiler OCI artifact:

```term
boot
  code '0.4.0'
  site 'oci://ghcr.io/cluesurf/fate/code@sha256:...'
```

## Project and user layout on disk

- **Committed**: `deck.term`, `role.term`, `lock.term`, `hold.json`, `zone.term`, `laws.term`, `code/`, `test/`, `.base/@fate/code/memory/`.
- **Generated / ignored**: `host/` (`host/code/` compiled project modules, `host/deck/` compiled dependencies + shared `host/deck/term/runtime.ts`, `host/.cache/roll.json` build metadata), `override.term` (uncommitted local toolchain override from `term use --local`), `build/` (web browser bundles), `link/` (installed dependencies), `.base/@fate/code/cache/` and `boot/`.
- **Global store (`~/.base/`)**: `@fate/code/code/<ver>/` (hard-linked verified releases with pre-warmed stdlib cache), `@fate/code/call/term` (active launcher symlink on `PATH`), `@fate/code/base/` (shared cross-project parse/mill/OCI cache), `~/.base/deck.term` and `lock.term` (for `-g` installs).

## Global flags

Accepted by every `term` command (minimal quiet output by default, or pass `-v` / `--verbose` for detailed step traces and framed child logs):

| Flag | Short / Alias | Values / Default | Purpose |
| --- | --- | --- | --- |
| `--help` | `-h` | boolean (`false`) | Print usage and flags |
| `--version` | `-V` (or bare `term -v`) | boolean (`false`) | Print active Term version |
| `--format` | `-F`, `--json` | `line \| json \| link` (`line`) | Structured response format (`--json` = `--format json`) |
| `--quiet` | `-q` | boolean (`false`) | Print only failures and closing item |
| `--verbose` | `-v` | boolean (`false`) | Print step-by-step build/run trace and framed child output |
| `--trace` | | boolean (`false`) | Print internal compiler trace items |
| `--log-format` | | `json` | Stream one JSON event object per line to stdout |
| `--color` | | `auto \| always \| never` (`auto`) | Control ANSI color (honors `NO_COLOR`/`FORCE_COLOR`) |
| `--timezone` | `--utc` *(hidden -> `utc`)* | `local` \| `utc` \| `pt` \| `est` \| IANA | Format displayed timestamps |
| `--plain` | | boolean (`false`) | Plain single-sentence output for screen readers/logs |
| `--strict` | | boolean (`false`) | Treat warnings as failures (exit 1) |
| `--progress` / `--no-progress` | | boolean (`true`) | Toggle spinner animation |
| `--answer` | `-y` / `--yes` *(hidden -> `yes`)* | `yes \| no` | Answer interactive prompts automatically |
| `--child-output` | `--raw` *(hidden -> `raw`)* | `captured \| raw` (`captured`) | Frame child process stdout/stderr or pass raw |
| `--service` | | text | Filter combined multi-service output to one service |
| `--limit` | `-a` / `--all` *(unlimited)* | number or `all` | Cap shown diagnostics/list entries (`--all` shows all) |

## Term 0.4.0 canonical commands

### Project lifecycle

| Command | Hidden Aliases | Key Flags & Purpose |
| --- | --- | --- |
| `term create [name]` | `init`, `new` | Scaffold project (`deck.term`, `code/boot.term`, `test/boot.term`, `.gitignore`) without overwriting existing files |
| `term run [mode] [entry]` | `r` | Compile and run natively by default (pure raw stdout/stderr for one-shot scripts, or pass `-v` for framed trace). Supports `--port`/`-p`, `--environment`/`-e <rust\|node\|swift\|kotlin>`, `--remote`, `--output`/`-o`, `--source-map`, `--sandbox` |
| `term develop` | `dev` | Long-lived HTTP compiler worker or hot-reloading native app dev loop (`--target`, `--page`, `--entry`, `--port`) |
| `term stop` | | Stop running `term run` / `term develop` processes (`--port`/`-p` comma list, else all) |
| `term serve mcp` | | Start the Model Context Protocol (MCP) server over stdio for coding agents |
| `term serve language` | | Start the Language Server Protocol (LSP) server over stdio for editor diagnostics, hover, goto-definition, completion, and formatting |
| `term interact` | `repl` | Start interactive evaluation shell (`help`, `defs`, `clear`, `exit`/`quit`, supporting inline `firm`/`flex`/`save`/`task`/`form`) |
| `term build [file]` | `b` | Compile project (default separate compilation to `host/code/` + `host/deck/` with single-line summary, or `-v` verbose). `--merged`, `--watch`/`-w`, `--source-map`, `--explain`, `--trees`, `--emit <node\|rust\|swift\|kotlin\|wgsl\|hvm\|llvm\|wasm>`, `--output`/`-o`, `--units`, `--environment`/`-e`, `--compile`, `--run`, `--main`, `--target <macos\|ios\|android\|linux\|windows\|compose\|compose-android\|uikit\|expo>`, `--page`, `--entry`, `--url`, `--sign`, `--team`, `--link` |
| `term bundle [entry]` | | Bundle SSR app into deployable target (`--target cloudflare`) |
| `term package` | `pack` | Package native app (`--target` required, `--entry`, `--page`, `--team`, `--link`, `--sign`, `--dmg`, `--output`) |
| `term release <directory>` | | Build and sign OTA updates for native cask apps (`--channel`, `--target`, `--page`, `--sign`) |
| `term clean [target]` | | Remove generated artifacts: `deck` (default: `host/`, `make/`, `hold/`, cache), `boot` (`build/`, `work/`, boot runners), `tail` (logs), `base` (`~/.base/@fate/code/base/`) |

### Code quality and verification

| Command | Hidden Aliases | Key Flags & Purpose |
| --- | --- | --- |
| `term check <file>` | `c` | Type-check one file with project imports and roles (dependency warnings hidden by default, or pass `--all` to show all). `--fix` applies `sure: true` fixes (up to 4 rounds), `--sandbox <pure\|plugin\|strict>` / `--allow <cap>` / `--audit-capabilities` enforce compile-time sandbox gates, `--format json` outputs diagnostics + edits |
| `term check view [path]` | | Validate sandboxed `view` documents (`--find` outputs extracted query manifest) |
| `term format [paths...]` | `fmt` | Format `.term` files in place (`--check` read-only exit 1 if unformatted, `--list` stdout) |
| `term lint [paths...]` | | Style, unused bindings, and manifest lints (`--fix` applies safe edits) |
| `term test [filter]` | `t` | Run tests and proof laws natively by default (`--case <phrase>`, `--update` snapshots, `--environment`/`-e <rust\|node\|swift\|kotlin>`, `--watch`/`-w`, `--merged`, `--timeout <s>`, `--jobs`/`-j <n>`) |
| `term prove [paths...]` | `p` | Proof gate (`--write` updates `hold.json`, `--lean`, `--cross`, `--report` via `laws.term`, `--no-cache`, `--force`/`-f`, `--json`) |
| `term fuzz [glob]` | | Differential compiler fuzzing and oracles (`--runs`, `--seeds`, `--timeout`, `--budget <ms>`, `--json`) |
| `term synthesize [spec...]` | `synth` | Spec-driven verified synthesis until `term prove` passes (`--specification-file`/`--spec-file`, `--port`, `--law`, `--max-cost`, `--max-rounds`, `--max-turns`, `--minutes`, `--max-tokens`, `--no-lean`, `--no-example`) |
| `term benchmark [filter]` | `bench` | Time `time-` tasks (`--file`, `--save`, `--compare`, `--fail-on-regression`, `--markdown`, `--history`, `--json`) |
| `term benchmark compare` | `bench compare` | Cross-backend benchmarks vs hand-written baselines |
| `term profile <file>` | | Profile CPU (`--cpu`, default) or memory (`--memory`, `--top`, `--json`) |
| `term debug [file]` | | Debug a `.term` program over DAP (`--dap`), V8 Inspector, or LLDB (`--target <node\|rust>`, `--source-map`, `--record`, `--trace-file <path>`) |

### Package management

| Command | Hidden Aliases | Key Flags & Purpose |
| --- | --- | --- |
| `term install [target]` | `i`, `add` | With no args, install `lock.term` deps into `link/` (`--clean`, `--offline`). With `@scope/pkg [ver]`, add to `deck.term` and install (`-g` installs CLI globally). With `<semver>` (e.g. `0.4.0`), install that Term toolchain release without switching active launcher |
| `term remove <target>` | `rm`, `uninstall` | Remove a dependency (`@scope/pkg`, `--dry-run`, `-g`) or an unused installed Term toolchain release (`<semver>`) |
| `term upgrade [target]` | `up`, `update` | Upgrade Term to the newest verified release (or upgrade a `@scope/pkg` dependency, passing `--check` for a dry-run check) |
| `term link [path]` | | Symlink local deck for development |
| `term unlink [path]` | | Remove local symlink |
| `term audit` | | Advisory + integrity audit (`--code` static scan, `--sarif <path>`, `--format <human\|json\|sarif>`, `--fix`) |
| `term publish` | | Build deterministic gzip ustar archive, sign Ed25519 OCI v2 manifest, push (`--dry-run`, `--registry`) |
| `term login` / `term logout` | | Authenticate with `fate.surf` (`--again`) or clear saved token |
| `term bump [level]` | | Bump `mark` in `deck.term` (`major`, `minor`, `patch`, `rc`, `beta`, `1`/`2`/`3`) |
| `term trust <key>` | | Add an Ed25519 public key to the scope key set (`--registry`) |
| `term untrust <key>` | | Remove an Ed25519 public key from the scope key set (`--registry`) |
| `term ping` | | Announce an already-published version to the package index (`--registry`) |

### Inspection and transformation

| Command | Hidden Aliases | Key Flags & Purpose |
| --- | --- | --- |
| `term list [kind]` | `ls` | Inspect project entities (`deck`, `exception`, `task`, `dock`, `tell`, `kind`). `--private`, `--host <pkg>`, `--path` (raise call paths), `--diff <file\|git-ref>` |
| `term show` | | Print active toolchain version and platform |
| `term show package [deck]` | | Print `deck.term` summary |
| `term show version` | | Print current package version |
| `term show tools` | | Check availability/versions of `cargo`, `rustc`, `swiftc`, `kotlinc`, `java` |
| `term show diagnostic [id]` | | Explain diagnostic by name (`type-mismatch`), code (`0007`), JSON id (`7`), or lint (`L019`), omit for catalog |
| `term show symbol <name>` | | Print symbol definition, docs, signature forms, uses, and callees (`--budget <tokens>`, default `4000`) |
| `term show versions` | | Show installed Term versions (`active launcher`, `global default`, `active here`) |
| `term show toolchain` | | Print active Term version and priority rule matched |
| `term inspect [target]` | | List module public exports (`--kind form\|task`, `--all`, `--json`, `--csv`) |
| `term convert [file]` | | Convert data between `.term` (and legacy `.tree`), compact `--pack` (`.line`), `--json` (`--keep` preserves kebab-case), `--tree` (from JSON), and binary `--code` (`--canonical` uncompressed), `--lines`, `--trees`, `--check` |

### Toolchain management and supporting utilities

| Command | Hidden Aliases | Purpose |
| --- | --- | --- |
| `term use <ver\|prev\|clear>` | `pin`, `unpin`, `rollback` | Select Term version: project pin in `deck.term` + `lock.term` (default), uncommitted machine override in `override.term` (`--local`), or global fallback (`-g` / `--global`). `term use prev` switches back locally, and `term use clear` removes the active pin |
| `term prune` | | Dry-run unused versions older than `--days` (default 90), `--apply` deletes |
| `term verify` | | Verify active install against the signed release manifest |
| `term search [range]` | | Query available releases (`--all` for every platform) |
| `term teach [topic]` | | Write coding-agent skill file to `.claude/skills/term/SKILL.md`, or pass `--print` to print the embedded spec (`syntax`, `proofs`, `dsl`, `stdlib`, `mcp`, `cli`) |
| `term remember <fact>` | | Save git-tracked project fact (`--name`, `--kind <decision\|convention\|constraint\|reference\|note>`, `--format`) |
| `term recall [query]` | | List (`--kind`), search, or show one (`--exact` / `-e`) `.base/@fate/code/memory/` fact |
| `term forget <name>` | | Remove a remembered `.base/@fate/code/memory/` fact by name |
| `term wrap [args...]` | `env` | Manage `zone.term` secrets and inject into child env only |
| `term complete [shell]` | | Emit `bash`, `zsh`, or `fish` completion script |
| `term diagnose` | | Verify active install, version rules, native compilers, and project manifests |

Version selection priority (highest first): `term +<ver> <cmd>`, `TERM_VERSION`, nearest `override.term` (`term use --local`), nearest `deck.term` (`need`) + `lock.term` (`term use`), global default (`term use -g`), active launcher (`call/term`). Set `TERM_NEED=local` in CI to forbid on-demand downloads.

## `term teach` behavior

`term teach` locates the nearest enclosing `deck.term` and writes `.claude/skills/term/SKILL.md` matching the running front toolchain version:

- Embeds a generated HTML comment marker right after the frontmatter.
- Re-running updates the file whenever the version output changes (`state`: `written`, `updated`, or `current`).
- If an existing `SKILL.md` lacks the generated marker, Term leaves manual edits untouched (`state: "kept"`) and exits `1`.
- `--format json` emits `{"file":".claude/skills/term/SKILL.md","state":"written|updated|current|kept"}`.

## Exit codes and key environment variables

| Exit code | Closing glyph | Meaning |
| --- | --- | --- |
| `0` | `✓`, `▲`, `●` | Succeeded (warnings allowed unless `--strict` is passed) |
| `1` | `✗` | Code, test, proof, lint, audit, or unowned-skill failure |
| `2` | `✗` | Command-line usage error or invalid `--case` / explicit test filter |
| `3` | `✗` | Missing required toolchain or environment resource |
| `70` | `✗` | Internal compiler defect (writes crash log) |
| `130` | `○` | Interrupted by Ctrl-C |

Key environment variables: `TERM_VERSION`, `TERM_NEED=local`, `TERM_LEAN` (path to `lean`), `TERM_UNKNOWN_SEAM=1`, `TERM_INFER_STRICT=1`, `TERM_INFER_AMBIGUOUS=0`, `TERM_WIDTH_RANGES=1`, `TERM_PROOF_BUDGET`, `TERM_KERNEL_TRACE=1`, `TERM_ROOT`, `TERM_ZONE`.
