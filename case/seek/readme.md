# seek

Fast recursive text and file search written in pure Term.

## Features

- Regular expression search via `@term/base/regex` and literal search with `--fixed` (`-F`)
- Declarative CLI schema using `hook`, `slot`, and `take` with `--help` and POSIX exit codes (`0` match, `1` no match, `2` error)
- Case-insensitive (`-i`), inverted (`-v`), count-only (`-c`), file-list (`-l`), `--max`, and `--ext` filters
- Surrounding context lines (`-C <n>` / `--context <n>`) with deduplicated windows and `--` block separators
- Deterministic sorted directory traversal skipping `.git`, `node_modules`, `host`, `target`, and binary or non-UTF-8 files
- Build-time proven `rule` laws and list-bounds checks verified by `term hold`, plus `tree`/`fuse` templates
- Native Rust binary compilation with identical output across Node and Rust

## Compared with grep and ripgrep

Seek provides familiar `grep` and `ripgrep` flags and exit codes in pure Term with zero external dependencies, declarative `hook` CLI parsing, build-time verified bounds and invariants, and single-command native Rust binary compilation.

## What to read in the code

- [`code/boot.tree`](./code/boot.tree) declares the `hook seek` CLI schema (`slot` positionals and `take` flags), exit codes (`0`/`1`/`2`), and output orchestration.
- [`code/matcher.tree`](./code/matcher.tree) defines `search-options`, `match-line`, and `file-result`, regex and literal matching, context window clamping, and proven `rule` laws.
- [`code/walk.tree`](./code/walk.tree) uses `tree`/`fuse` entry-kind templates, deterministic directory traversal, ignored directory filtering, extension filtering, and NUL/UTF-8 binary file detection.
- [`test/seek.tree`](./test/seek.tree) tests literal, regex, case-insensitive, inverted, context, summary, filesystem traversal, and exit-code behavior.

## Commands

```
term run code/boot.tree -- seek --help
term test
term hold
term make code/boot.tree --emit rust --build
```

## Examples

```
term run code/boot.tree -- seek "task\s+\w+" code
term run code/boot.tree -- seek -F -i "search-options" --ext tree .
term run code/boot.tree -- seek -C 1 -c "context" code
term run code/boot.tree -- seek -l --max 1 "boot" .
```
