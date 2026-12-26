# Fate CLI and Manifests Specification

`fate` is a single standalone native binary (zero Node.js required) implementing the Fate `0.4.2` CLI. Status items stream to standard error while requested outputs, lists, converted payloads, and `--json` results stream cleanly to standard output.

## Manifests and project configuration

### `deck.fate` (package manifest)

```fate
deck @alice/tools
  head 'Small tools for Alice'
  mark '1.4.2'
  lock 'Apache-2.0'
  site 'https://github.com/alice/tools'
  mind 'Alice Example', base 'alice@example.com'
  make 'text'
  boot ./code/boot
  need @fate/code, mark '0.4.x'

  base bob, 'ghcr.io/bobs-place/fate'
  link @alice/format, mark '0.2.x'
  link @bob/parse, mark '^1.2.0'
```

| Field | Purpose | Notes |
| --- | --- | --- |
| `deck <name>` | Package identity (`name` or `@scope/name`) | Publishing requires `@scope/name` unless `--registry` is passed |
| `mark <semver>` | Package version | Read by `publish`, `bump`, `install` |
| `boot <path>` | Default `fate run` entry module | Defaults to `./code/boot` (`boot` task) |
| `line <dir>` | CLI command folder (`<dir>/base.fate`) | Compiled on `fate publish`, exposed via `fate install -g` |
| `code <dir>` | Source folder (default `./code`) | `@scope/name/x` checks `<code-root>/x.fate` before root |
| `role <path>` | Dialect map file | Defaults to `base/role.fate`, then `role.fate` |
| `link <pkg>, mark <range>` | Dependency + SemVer range | `@fate/base` is built into the compiler and needs no `link` |
| `need @fate/code, mark <range>` | Pinned Fate toolchain constraint | Written by `fate use <version>` |
| `base <scope>, <oci-url>` | Route one scope to a custom OCI registry | `base` under `mind` is author email |
| `host <oci-url>` | Group nested `link` entries under one OCI registry | Used for multi-dep custom registries |
| `head`, `lock`, `site`, `make`, `mind` | Description, license, repo URL, keywords, author | OCI Artifact v2 omits `mind` from signed manifests |
| `deck ./sub` | Workspace member directory | Discovered by `fate test`, `fate build`, `fate install` |
| `case work` | Dev-only dependency group | Installs `host` groups inside `case work` |

Never declare `test ./test` in `deck.fate` (`fate test` auto-discovers `test/`, and `fate lint` warns `L055` on redundant manifest fields). `fate install`, `remove`, `bump`, and `use` rewrite `deck.fate` in canonical order and drop comments. Standalone scripts also run directly with `fate run ./script.fate` without any `deck.fate`.

### `base/role.fate` (dialect mapping)

```fate
role host
  take @/code/data/**/*.fate

role code
  take @/code/**/*.fate
    miss @/code/data/**/*.fate
```

- Roles: `code` (default), `host` (data files), `view` (sandboxed UI documents), `site` (HTTP routes), `call` (CLI `hook` commands), `mill` (`mine`/`mint` grammars checked without emitting), `book` (docs, currently compiled as code).
- Rules match top-to-bottom (`take <glob>` includes, `miss <glob>` excludes, `@` is package root). First match wins.
- Concise syntax is active by default everywhere. Add `mark base` under `role code` only to opt matched files into verbose spelling.

### `lock.fate` (pinned lockfile)

```fate
lock '1'

need @fate/code
  code '0.4.2'
  hash 'sha256:...'

deck @alice/tools
  code '0.1.0'
  hash 'sha256:...'
  site 'oci://ghcr.io/alice/tools'
  key 'ed25519:...'
```

Note the field split: `deck.fate` uses `mark '<version>'` while `lock.fate` uses `code '<version>'` plus SHA-256 manifest digest and Ed25519 signing key. Commit `lock.fate` to git.

### `boot.fate` (bootstrap release pin)

Used at the Fate toolchain root to pin the verified stage0 compiler OCI artifact:

```fate
boot
  code '0.4.2'
  site 'oci://ghcr.io/cluesurf/fate/code@sha256:...'
```

## Project and user layout on disk

- **Committed**: `deck.fate`, `base/role.fate`, `lock.fate`, `hold.json`, `zone.fate`, `laws.fate`, `code/`, `test/`, `.base/@fate/code/memory/`.
- **Generated / ignored**: `host/` (`host/code/` compiled project modules, `host/deck/` compiled dependencies + shared runtime, `host/.cache/roll.json` build metadata), `override.fate` (uncommitted local toolchain override from `fate use --local`), `build/` (web browser bundles), `link/` (installed dependencies), `.base/@fate/code/cache/` and `boot/`.
- **Global store (`~/.base/`)**: `@fate/code/code/<ver>/` (hard-linked verified releases with pre-warmed stdlib cache), `@fate/code/call/fate` (active launcher symlink on `PATH`), `@fate/code/base/` (shared cross-project parse/mill/OCI cache), `~/.base/deck.fate` and `lock.fate` (for `-g` installs).

## Global flags

Accepted by every `fate` command (minimal quiet output by default, or pass `-v` / `--verbose` for detailed step traces and framed child logs):

| Flag | Short / Alias | Values / Default | Purpose |
| --- | --- | --- | --- |
| `--help` | `-h` | boolean (`false`) | Print usage and flags |
| `--version` | `-V` | boolean (`false`) | Print active Fate version |
| `--format` | `-F`, `--json` | `line \| json \| link` (`line`) | Structured response format (`--json` = `--format json`) |
| `--quiet` | `-q` | boolean (`false`) | Print only failures and closing item |
| `--verbose` | `-v` | boolean (`false`) | Print step-by-step build/run trace and framed child output |
| `--trace` | | boolean (`false`) | Print internal compiler trace items |
| `--log-format` | | `json` | Stream one JSON event object per line to stdout |
| `--color` | | `auto \| always \| never` (`auto`) | Control ANSI color (honors `NO_COLOR`/`FORCE_COLOR`) |
| `--timezone` | `--utc` | `local` \| `utc` \| `pt` \| `est` \| IANA | Format displayed timestamps |
| `--plain` | | boolean (`false`) | Plain single-sentence output for screen readers and logs |
| `--strict` | | boolean (`false`) | Treat warnings as failures (exit 1) |
| `--progress` / `--no-progress` | | boolean (`true`) | Toggle spinner animation |
| `--answer` | `-y` / `--yes` | `yes \| no` | Answer interactive prompts automatically |
| `--child-output` | `--raw` | `captured \| raw` (`captured`) | Frame child process stdout/stderr or pass raw |
| `--service` | | text | Filter combined multi-service output to one service |
| `--limit` | `-a` / `--all` | number or `all` | Cap shown diagnostics/list entries (`--all` shows all) |

## Fate 0.4.2 canonical commands

The canonical CLI verb list below is pinned 1-to-1 to `deck/command/code/line/base.fate` (`canonical-cli-verbs()` in `deck/command/code/work/docs/compact-guide.fate`).

### Build and execution

| Command | Key flags and purpose |
| --- | --- |
| `fate create [name]` | Scaffold project (`deck.fate`, `code/boot.fate`, `test/boot.fate`, `.gitignore`) without overwriting existing files |
| `fate run [mode] [entry]` | Compile and run natively by default (`--port`/`-p`, `--environment`/`-e <rust\|node\|swift\|kotlin>`, `--output`/`-o`, `--source-map`, `--sandbox`, `--record`) |
| `fate replay` | Replay a recorded execution cassette (`--diff` to compare against a fresh run) |
| `fate develop` | Long-lived compiler worker or hot-reloading dev loop (`--target`, `--page`, `--entry`, `--port`) |
| `fate stop` | Stop running `fate run` or `fate develop` processes (`--port`/`-p`, else all) |
| `fate serve mcp` | Start the 11-tool Model Context Protocol (MCP) server over stdio for coding agents |
| `fate serve language` | Start the Language Server Protocol (LSP) server over stdio for editor diagnostics, hover, completion, and formatting |
| `fate interact` | Open the interactive REPL (`help`, `defs`, `clear`, `exit`/`quit`) |
| `fate build [file]` | Compile project (`--merged`, `--watch`/`-w`, `--source-map`, `--explain`, `--trees`, `--emit <node\|rust\|swift\|kotlin\|machine\|asm\|wat\|wasm\|llvm-ir\|llvm\|wgsl\|glsl\|hvm\|swiftui\|compose>`, `--output`/`-o`, `--units`, `--environment`/`-e`, `--compile`, `--run`, `--main`, `--target`) |
| `fate bundle [entry]` | Bundle SSR app for deployment (`--target cloudflare`) |
| `fate package` | Package native app (`--target`, `--entry`, `--page`, `--team`, `--link`, `--sign`, `--dmg`, `--output`) |
| `fate release <directory>` | Build and sign OTA updates for native cask apps (`--channel`, `--target`, `--page`, `--sign`) |
| `fate clean [target]` | Clear generated artifacts (`deck`, `boot`, `tail`, `base`) |

### Verify

| Command | Key flags and purpose |
| --- | --- |
| `fate check <file>` | Type, effect, and sandbox check (`--fix`, `--sandbox <pure\|script\|plugin\|local>`, `--allow <cap>`, `--audit-capabilities`, `--format json`, `fate check view [path]`) |
| `fate fix [paths...]` | Apply verified safe compiler fixes |
| `fate status` | Print project diagnostics summary |
| `fate format [paths...]` | Format `.fate` files in place (`--check`, `--list`) |
| `fate lint [paths...]` | Style, unused bindings, structural, and manifest lints (`--fix` applies safe edits) |
| `fate refactor` | Semantic refactoring across project modules |
| `fate test [filter]` | Run tests and proof laws natively by default (`--case <phrase>`, `--update`, `--deterministic`, `--environment`/`-e <rust\|node\|swift\|kotlin>`, `--watch`/`-w`, `--merged`, `--timeout <s>`, `--jobs`/`-j <n>`) |
| `fate prove [paths...]` | Proof gate (`--write` updates `hold.json`, `--lean`, `--emit-proof`, `--lock-specs`, `--cross`, `--report` via `laws.fate`, `--no-strict-termination`, `--no-cache`, `--force`/`-f`, `--json`) |
| `fate fuzz [glob]` | Differential compiler fuzzing and oracles (`--runs`, `--seeds`, `--timeout`, `--budget <ms>`, `--json`) |
| `fate synthesize [spec...]` | Spec-driven verified synthesis until `fate prove` passes |

### Measure

| Command | Key flags and purpose |
| --- | --- |
| `fate benchmark [filter]` | Time `time-` tasks (`--file`, `--save`, `--compare`, `--fail-on-regression`, `--markdown`, `--history`, `--json`) and `fate benchmark compare` cross-backend baselines |
| `fate profile <file>` | Profile CPU, allocations, heap, proofs, or assembly (`--lines`, `--allocations`, `--heap-live`, `--prove`, `--assembly`, `--save <tag>`, `--compare <tag>`, `--against <cmd>`, `--self-profile`, `--json`) |
| `fate trace` | Trace execution |
| `fate debug [file]` | Debug over DAP (`--dap`), V8 Inspector, or LLDB (`--target <node\|rust>`, `--source-map`, `--record`, `--trace-file <path>`) |

### Packages

| Command | Key flags and purpose |
| --- | --- |
| `fate install [target]` | Install `lock.fate` dependencies (`--clean`, `--offline`), add `@scope/pkg [ver]`, or install a toolchain `<semver>` (`-g` installs CLI globally) |
| `fate add <pkg>` | Add dependency to `deck.fate` and install |
| `fate remove <target>` | Remove a dependency (`@scope/pkg`, `--dry-run`, `-g`) or unused toolchain release (`<semver>`) |
| `fate link [path]` / `fate unlink [path]` | Symlink or unlink a local deck for development |
| `fate audit` | Security, advisory, and capability audit (`--capabilities`, `--unsafe`, `--code`, `--sarif <path>`, `--format <human\|json\|sarif>`, `--fix`) |
| `fate publish` | Build deterministic archive, sign Ed25519 OCI v2 manifest, push (`--dry-run`, `--registry`) |
| `fate login` / `fate logout` | Authenticate with `fate.surf` (`--again`) or clear saved token |
| `fate bump [level]` | Bump `mark` in `deck.fate` (`major`, `minor`, `patch`, `rc`, `beta`) |
| `fate trust <key>` / `fate untrust <key>` | Add or remove an Ed25519 public key in the scope key set |
| `fate ping` | Announce an already-published version to the package index |

### Inspect

| Command | Key flags and purpose |
| --- | --- |
| `fate inspect [target]` | Inspect module exports and semantic maps (`--map`, `--signatures`, `--dependencies`, `--effects`, `--callers`, `--outline`, `--kind form\|task`, `--all`, `--json`, `--csv`) |
| `fate list [kind]` | Inspect project entities (`deck`, `exception`, `task`, `dock`, `tell`, `kind`, `--private`, `--host <pkg>`, `--path`, `--diff <file\|git-ref> --strict`) |
| `fate compare` | Diff module APIs |
| `fate document` | Generate docs and offline guides (`--guide`, `--api-reference`, `--json`) |
| `fate convert [file]` | Convert data between `.fate`, `--pack`, `--json` (`--keep`), `--tree`, and binary `--code` (`--canonical`, `--lines`, `--trees`, `--check`) |
| `fate show [subcommand]` | Show version, `package`, `tools`, `diagnostic [id]`, `symbol <name> [--budget <tokens>]`, `versions`, `toolchain`, `grammar --format gbnf`, or `expanded <file> [--json]` |

### Toolchain and workspace

| Command | Purpose |
| --- | --- |
| `fate upgrade [target]` | Upgrade Fate to the newest verified release (or upgrade a dependency, `--check` dry run) |
| `fate rollback` | Revert to previous local toolchain version |
| `fate use <ver\|prev\|clear>` | Pin toolchain version in `deck.fate` + `lock.fate`, `--local` (`override.fate`), or `-g` |
| `fate default`, `fetch`, `pin`, `unpin`, `prune` | Manage global default, pre-download verified toolchains, pin/unpin versions, and prune old installs |
| `fate verify` | Verify active installation against signed release manifest or verify proof bundles (`--replay-only`) |
| `fate search [range]` | Query available signed releases (`--all`) |
| `fate teach [topic]` | Write `.claude/skills/fate/SKILL.md`, print full spec (`--print`, topics: `syntax`, `proofs`, `dsl`, `stdlib`, `mcp`, `cli`), or print byte-capped offline guides (`--guide`, `--api-reference`) |
| `fate remember` / `recall` / `forget` | Store, query, and delete git-tracked project facts under `.base/@fate/code/memory/` |
| `fate wrap` / `fate zone` | Manage `zone.fate` secrets and inject them into child environments only |
| `fate set` / `fate get` | Set or read workspace configuration values |
| `fate pull` / `fate push` / `fate load` | Workspace sync and deck resource loading |
| `fate complete [shell]` | Emit `bash`, `zsh`, or `fish` completions |
| `fate host`, `grammar`, `work`, `contract` | Host binding tools, grammar utilities, workspace tasks, and contract generation |
| `fate diagnose` | Verify active install, version rules, native compilers, and project manifests |
| `fate help` | Show CLI help or byte-capped compact guide (`--compact`) |

Version selection priority (highest first): `fate +<ver> <cmd>`, `FATE_VERSION`, nearest `override.fate` (`fate use --local`), nearest `deck.fate` (`need`) + `lock.fate` (`fate use`), global default (`fate use -g`), active launcher (`call/fate`). Set `FATE_NEED=local` in CI to forbid on-demand downloads.

## `fate teach` behavior

`fate teach` locates the nearest enclosing `deck.fate` and writes `.claude/skills/fate/SKILL.md` matching the installed toolchain version:

- Embeds a generated HTML comment marker right after the frontmatter.
- Re-running updates the file whenever the version output changes (`state`: `written`, `updated`, or `current`).
- If an existing `SKILL.md` lacks the generated marker, Fate leaves manual edits untouched (`state: "kept"`) and exits `1`.
- `--print` writes the full spec or chosen topic slice to stdout, `--guide` prints the byte-capped (`<= 2,500` UTF-8 bytes) syntax and CLI guide, and `--api-reference` prints the byte-capped (`<= 5,120` UTF-8 bytes) `@fate/base` API guide.

## Exit codes and key environment variables

| Exit code | Closing glyph | Meaning |
| --- | --- | --- |
| `0` | `✓`, `▲`, `●` | Succeeded (warnings allowed unless `--strict` is passed) |
| `1` | `✗` | Code, test, proof, lint, audit, or unowned-skill failure |
| `2` | `✗` | Command-line usage error, profile regression gate, or invalid test filter |
| `3` | `✗` | Missing required toolchain or environment resource |
| `70` | `✗` | Internal compiler defect (writes crash log) |
| `130` | `○` | Interrupted by Ctrl-C |

Key environment variables: `FATE_VERSION`, `FATE_NEED=local`, `FATE_LEAN` (path to `lean`), `FATE_WIDTH_RANGES=0`, `FATE_INFER_STRICT=1`, `FATE_INFER_AMBIGUOUS=0`, `FATE_STRICT_TERMINATION=1`, `FATE_STRICT=1`, `FATE_PROOF_BUDGET`, `FATE_KERNEL_TRACE=1`, `FATE_ROOT`, `FATE_ZONE`.
