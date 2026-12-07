# Contributing to Term

Every command here runs from the root of this repository, the folder
that holds this file. The rules an agent follows when editing this
codebase are in `AGENTS.md`.

## The one rule about paths

No absolute path is ever committed or published. That covers a path into
one machine's home folder, a home path into one person's layout, and a
relative path that climbs out of the repository root.
`pnpm term:self-contained` checks the tree, and the release checks every
payload it stages the same way. When a test needs an absolute path as
data, give it a fake root and put that root in
`task/term/self-contained.allow`, with the reason.

## Install

Building the compiler and native CLI from source requires
[Node.js](https://nodejs.org/en/download) 22.18 or newer (tooling runs
`.ts` scripts using Node's built-in type stripping),
[pnpm](https://pnpm.io/installation), and [Rust](https://rustup.rs/)
(`rustup` and `cargo`).

Testing the other native backends and mobile targets additionally uses
the toolchains below (suites skip automatically when an optional
toolchain is missing):

- [Swift](https://www.swift.org/install/) and
  [Xcode](https://developer.apple.com/xcode/) on macOS (Swift backend
  and iOS simulator suites via `xcrun simctl`)
- [JDK](https://adoptium.net/),
  [Kotlin](https://kotlinlang.org/docs/command-line.html), and
  [Maven](https://maven.apache.org/install.html) (Kotlin and JVM suites)
- [Android Studio and Android SDK](https://developer.android.com/studio)
  with an emulator (Android and Jetpack Compose mobile suites)
- [Lean 4](https://lean-lang.org/install/) (optional, for
  `term prove --lean` verification suites)

```sh
git clone https://github.com/cluesurf/term.git
cd term
pnpm install:all
```

`install:all` installs the root workspace and the packages that keep
their own lockfile (`deck/package`, `deck/grammar`, `deck/base`, and
`deck/language-server` outside the workspace).

## Build the CLI

Building the compiler from source (`pnpm make:cli`) requires the pinned
stage0 compiler at `~/.base/@term/code/stage0/<id>/compile.mjs` matching
`task/stage0.json`. On a cold fresh clone without stage0 cached yet,
place `term/host/compile.mjs` from the matching signed `@term/code`
release tarball at that path (in an already-bootstrapped checkout with
compiled workspace ports, `pnpm term:boot --install` or
`pnpm stage0:pin` installs it directly).

```sh
pnpm make:cli      # compile workspace ports and bundle host/line.js and workers
pnpm make:native    # build the standalone native Rust binary at host/native/term (after make:cli)
```

`make:cli` first runs `make:port`, which compiles every toolchain
module from `.tree` into `deck/<package>/host/port/`, then bundles
`host/line.js` and its worker scripts. Re-run `make:cli` after editing
any compiler, CLI, or toolchain `.tree` file so you never measure a
stale binary.

`make:cli` runs under the line lock (`task/term/line-lock.ts`). Only
one build of the CLI and its ports runs at a time in a checkout, because
ports compile with the working tree's compiler and a half-made edit
breaks it. A second `make:cli` started while one is running waits for
the first (up to an hour), so parallel work queues instead of colliding.

```sh
node task/term/line-lock.ts show                  # who holds it, or free
node task/term/line-lock.ts take --by <name>      # hold it while you edit a live compiler .tree by hand
node task/term/line-lock.ts free --by <name>      # release it
pnpm make:cli --by <name>                    # build while you hold it, without waiting on yourself
```

A lock whose process died is broken by the next taker. A lock taken by
hand lapses 15 minutes after it is taken however often it is renewed (or
sooner if a shorter `--hours` timeout is passed without renewal). The
lock lives in `.base/@term/code/line-lock/` and is never committed.

## Test one package or suite

Every test suite under `test/` and the workspace decks (`deck.tree`) is
written in `.tree` and runs through `term test`:

```sh
pnpm --dir deck/base exec node "$PWD/host/line.js" test         # standard library tests
pnpm --dir deck/base exec node "$PWD/host/line.js" build --trees # build the standard library
pnpm --dir deck/compiler exec node "$PWD/host/line.js" test     # compiler package tests
node host/line.js test test/compile/fill.tree                   # one cross-cutting suite
```

`$PWD` is the repository root, expanded before pnpm changes directory.
`term build` is the only full compile signal, while `term check` checks
one file without cross-file imports.

## The gate

```sh
pnpm term:test                   # every suite
pnpm term:test --only parser     # suites whose name holds "parser"
pnpm term:test --list            # list suites without running them
pnpm term:test --quick           # only suites that last took under 30 seconds
pnpm term:test --fresh           # every suite, ignoring the result cache
```

One line prints per suite with its pass count, exiting non-zero if any
suite fails. Suites run in parallel, longest first (`--jobs N`,
defaulting to CPU count minus one, capped at 8).

The gate keeps a result cache: a suite whose inputs have not changed
since its last pass answers from cache and prints `cached`. Run
`--fresh` before a release or whenever you doubt a cached result.
Changing the gate itself reruns every suite automatically.

Self-hosting and repository verification checks:

```sh
pnpm term:floor                                # verify non-.tree files stay within the floor baseline
pnpm term:fixpoint                             # verify stage1 == stage2 byte-for-byte on TS and Rust
pnpm term:two-substrate                        # verify Node bundle and native binary agree (after make:cli and make:native)
pnpm term:repro                                # verify reproducible native builds (after make:cli)
pnpm term:self-contained                       # verify no path leaks outside the repository
pnpm term:self-contained --payload <folder>    # verify a staged release payload
```

`term:self-contained` exits 0 when clean and 1 on any leak. Mentions of
notes and sites outside this repository may only decrease against
`task/term/self-contained.baseline.json`. After removing mentions, run
`pnpm term:self-contained --write-baseline` to lower the baseline (it
refuses to raise it).

## Toolchains

A full gate builds and runs emitted code on every backend, so it looks
for:

- `cargo` (Rust)
- `swiftc` (Swift), and on macOS the iOS simulator (`xcrun simctl`)
- `kotlinc`, a JDK, and Maven (Kotlin), plus the Android SDK and an
  emulator for mobile suites

A suite whose native toolchain is missing is skipped with the reason
printed and does not fail. After `pnpm install:all` and
`pnpm make:cli`, check which toolchains are installed on macOS, Linux,
or Windows with:

```sh
sh task/dev/bootstrap/start.sh check
powershell -ExecutionPolicy Bypass -File task\dev\bootstrap\start.ps1 check
```

## Tests that reach outside data

A few suites compare Term against external datasets this repository does
not carry. Each reads a path from the environment and skips when unset.
Relative paths resolve against your current working directory.

| variable            | what it names                                                                                 | suites                                               |
| ------------------- | --------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| `TERM_TEST_MODULES` | a project with `@playwright/test` and `string-width` installed when the Term root has neither | web suites and the cell grid width table             |
| `TERM_VOCABULARY`   | a `terms.json` word list for vocabulary checks                                                | `test/compile/head-words.tree`                       |
| `TERM_SEED_TREE`    | a checkout of the `seed.tree` project                                                         | `test/check/law-english.tree`                        |
| `BEAT_TERM_ROOT`    | the `beat-term` app folder                                                                    | `beat-term` app builds                               |
| `DATABASE_URL`      | a Postgres database the suites may write                                                      | `test/site/blog-db.tree`, `test/site/blog-loop.tree` |

## Release

```sh
pnpm term:release --dry      # build tmp/release/<version>/term-<platform>.tar.gz for every platform and stop
pnpm term:release            # build, publish @term/code to ghcr.io/cluesurf/term/code, and update the index
```

Every staged payload passes `term:self-contained --payload` before
packing, and any leak aborts the release with nothing published.

Credentials come from environment variables, and this repository holds
no secret store:

| variable                                               | for                                                                               |
| ------------------------------------------------------ | --------------------------------------------------------------------------------- |
| `TERM_OCI_TOKEN`, `TERM_OCI_USERNAME`, `TERM_OCI_HOST` | registry push to the host `TERM_OCI_HOST` names (default `ghcr.io`)               |
| `GHCR_TOKEN`, `GHCR_USERNAME`                          | registry push to `ghcr.io` when `TERM_OCI_TOKEN` is unset                         |
| `TERM_RELEASE_REGISTRY`                                | alternate registry for both publishing and toolchain updates (`term fetch`, `term update`), as `oci://host/namespace` |
| `TERM_MACHINE_MODULE`                                  | module that rents the Windows machine the `windows-x64` build runs on             |

Without either token, pushing falls back to Docker credentials
(`$DOCKER_CONFIG/config.json`). Without `TERM_MACHINE_MODULE`, a dry run
can pack `windows-x64` locally with `--windows-cross`.

`pnpm term:distro` packs Linux and Windows packages under
`tmp/release/<version>/distro/` without publishing, and
`pnpm term:distro --commit` writes the signed indexes and public
installer files to `--site <folder>`, else `TERM_SITE_DIR`, else
`host/site/`.
