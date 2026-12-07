# flux

Interactive Cellular Automata and Conway's Game of Life in pure Term (`.tree`), with build-time proven grid bounds, population conservation laws, declarative CLI flags (`hook`/`take`), declarative `@term/application` reactive views and `look` styles, terminal rendering, and byte-identical simulation across Node, Rust, Swift, and Kotlin.

## Features

- Conway's Game of Life default (`B3/S23`) plus custom `B/S` rules including HighLife (`B36/S23`), Seeds (`B2/S`), and Day & Night (`B3678/S34678`)
- Built-in classic presets via `tree`/`fuse` templates: `glider`, `blinker`, `toad`, `pulsar`, `r-pentomino`, and `gosper` (Gosper Glider Gun)
- Switchable toroidal wrap-around grids and bounded dead-wall edges
- Declarative `hook flux` CLI flags (`--preset`, `--rule`, `--steps`, `--width`, `--height`, `--bounded`, `--animate`, `--delay`, `--html`)
- Live terminal animation (`--animate`) using Unicode half-blocks and `@term/base/clock` sleep
- Declarative `@term/application` reactive UI (`code/view.tree`), `style` DSL (`site/style/look.tree`), and `hook /` web route (`code/web.tree`) with zero HTML or CSS string concatenation
- Byte-identical deterministic simulation output across Node, Rust, Swift, and Kotlin

## Compared with standard Game of Life implementations

Standard Game of Life scripts rely on ad-hoc index arithmetic (`y * width + x`), hand-rolled HTML/CSS template strings, imperative `argv` loops, and silent out-of-bounds or negative modulo bugs that only surface at runtime. `flux` models the simulation grid in typed `.tree` forms (`world`, `rule-set`, `world-stats`) whose bounds and invariants are checked at compile time by `term prove`, pairs them with Term's declarative UI (`view`), stylesheet (`look`), and CLI (`hook`) DSLs, and runs identically across four native backends:

- `toroidal-index-in-bounds` proves `0 <= y * width + x < height * width` whenever `0 <= x < width` and `0 <= y < height`
- `wrap-coord` and `clamp-coord` prove `0 <= back < limit` for every positive dimension, eliminating negative modulo defects
- `population-partition-conserved` and `step-advances-generation` prove `alive + dead == total` and monotonic generation advancement
- Every `get(...)` cell lookup is statically verified in-bounds with zero runtime bounds failures

## What to read in the code

- [`code/grid.tree`](./code/grid.tree): 2D grid model (`world`, `rule-set`, `world-stats`), safe guarded indexing (`cell-index`, `cell-at`, `set-cell`, `toggle-cell`), `B/S` rule parser, Moore neighbor step engine, `tree`/`fuse` presets, and proven `rule` laws
- [`code/view.tree`](./code/view.tree): declarative `@term/application` reactive components (`flux-app`, `flux-board`, `flux-controls`, `flux-stats`) driven by signals and event handlers, plus `render-view-html` over `@term/application/dom/page`
- [`site/style/look.tree`](./site/style/look.tree): declarative `style` DSL (`tone`, `base`, `face`, `case`) compiling to static CSS and native style tables
- [`code/render.tree`](./code/render.tree): crisp ASCII box renderer (`render-ascii`), Unicode half-block frame renderer (`render-blocks`), and view exporter bridge
- [`code/web.tree`](./code/web.tree): declarative `hook /` web entrypoint serving the interactive Flux view and stylesheet via `term run code/web.tree`
- [`code/boot.tree`](./code/boot.tree): declarative `hook flux` CLI schema and 4-target simulation runner (`boot` / `bare-console` / `run-flux`)
- [`test/flux.tree`](./test/flux.tree): Blinker/Toad period-2 and Pulsar period-3 oscillator proofs, Glider `(1, 1)` diagonal shift, toroidal vs bounded divergence, HighLife/Seeds rules, Gosper Gun emission, terminal renderers, and declarative view + signal tests

## Develop

```
term run
term run -- --preset pulsar --steps 12
term run -- --preset gosper --rule B3/S23 --steps 40 --html flux.html
term run -- --preset r-pentomino --steps 60 --animate --delay 80
term run code/web.tree --port 4901
term test
term prove
term build code/boot.tree --emit rust --compile
```
