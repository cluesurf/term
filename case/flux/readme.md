# flux

Interactive Cellular Automata and Conway's Game of Life in pure Term (`.tree`), with build-time proven grid bounds, population conservation laws, terminal animation, standalone interactive HTML Canvas export, and byte-identical execution across Node, Rust, Swift, and Kotlin.

## Features

- Conway's Game of Life default (`B3/S23`) plus custom `B/S` rules including HighLife (`B36/S23`), Seeds (`B2/S`), and Day & Night (`B3678/S34678`)
- Built-in classic presets: `glider`, `blinker`, `toad`, `pulsar`, `r-pentomino`, and `gosper` (Gosper Glider Gun)
- Switchable toroidal wrap-around grids and bounded dead-wall edges
- Live terminal animation (`--animate`) using Unicode half-blocks and `@term/base/clock` sleep
- Standalone zero-dependency interactive HTML + Canvas exporter (`--html <out.html>`) with play/pause, step, click-to-toggle cells, preset switching, and live `B/S` rule editing
- Byte-identical deterministic simulation output across Node, Rust, Swift, and Kotlin

## Compared with standard Game of Life implementations

Standard Game of Life scripts rely on ad-hoc index arithmetic (`y * width + x`) and silent out-of-bounds or negative modulo bugs that only surface at runtime. `flux` models the simulation grid in typed `.tree` forms (`world`, `rule-set`, `world-stats`) whose bounds and invariants are checked at compile time by `term prove`:

- `toroidal-index-in-bounds` proves `0 <= y * width + x < height * width` whenever `0 <= x < width` and `0 <= y < height`
- `wrap-coord` and `clamp-coord` prove `0 <= back < limit` for every positive dimension, eliminating negative modulo defects
- `population-partition-conserved` and `step-advances-generation` prove `alive + dead == total` and monotonic generation advancement
- Every `get(...)` cell lookup is statically verified in-bounds across all four targets with zero runtime bounds failures

## What to read in the code

- [`code/grid.tree`](./code/grid.tree): 2D grid model (`world`, `rule-set`, `world-stats`), safe guarded indexing (`cell-index`, `cell-at`, `set-cell`), `B/S` rule parser, Moore neighbor step engine, classic presets, and proven `rule` laws
- [`code/render.tree`](./code/render.tree): crisp ASCII box renderer (`render-ascii`), Unicode half-block frame renderer (`render-blocks`), and interactive HTML Canvas page generator (`render-html`)
- [`code/boot.tree`](./code/boot.tree): CLI flag parser (`--preset`, `--rule`, `--steps`, `--width`, `--height`, `--bounded`, `--animate`, `--delay`, `--html`) and simulation entry point
- [`test/flux.tree`](./test/flux.tree): Blinker/Toad period-2 and Pulsar period-3 oscillator proofs, Glider `(1, 1)` diagonal shift, toroidal vs bounded divergence, HighLife/Seeds rules, Gosper Gun emission, and renderer checks

## Develop

```
term run
term run -- --preset pulsar --steps 12
term run -- --preset gosper --rule B3/S23 --steps 40 --html /tmp/flux.html
term run -- --preset r-pentomino --steps 60 --animate --delay 80
term test
term prove
term build code/boot.tree --emit rust --compile
```
