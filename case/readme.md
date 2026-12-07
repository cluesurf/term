# Examples (`case/`)

Three complete reference applications written in pure Term (`.tree`), built, tested, proven ahead of time, and compiled across targets. Each mirrors a familiar standard app so you can read real idiomatic Term code side by side with a domain you already know.

| app | familiar counterpart | domain | core operation |
| --- | --- | --- | --- |
| [`note`](./note) | Like TodoMVC / Todoist plus a full REST API | Application development | Manage information |
| [`seek`](./seek) | Simplified `grep` / `ripgrep` CLI | Systems and scripting | Discover information |
| [`flux`](./flux) | Conway's Game of Life and cellular automata | Computation and simulation | Transform information |

## [`note`](./note) (Todo app and REST API)

Like TodoMVC and a Todoist backend combined, built with Term's declarative `@term/application` web framework, `style` DSL, JSON persistence, multi-facet filtering and sorting, live HTTP integration tests, build-time safety proofs, and shared cross-target models and views across web, Rust, iOS, and Android.

## [`seek`](./seek) (Simplified `grep` CLI)

A lightweight, simplified `grep` / `ripgrep` command-line search tool built with Term's declarative `hook`/`slot`/`take` CLI DSL. Demonstrates recursive directory traversal, regular expression and fixed-string search, case-insensitive and inverted matches, context lines, POSIX exit codes, proven slice bounds, and compiling to a standalone native Rust binary.

## [`flux`](./flux) (Conway's Game of Life)

Conway's Game of Life (`B3/S23`) and configurable `B/S` cellular automata (`HighLife`, `Seeds`, `Day & Night`) with classic presets, toroidal and bounded 2D grids, build-time proven grid bounds and population invariants, declarative `@term/application` views and styles, terminal rendering, and byte-identical simulation across Node, Rust, Swift, and Kotlin.
