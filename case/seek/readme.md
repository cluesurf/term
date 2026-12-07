# seek

Fast recursive text and file search written in pure Term.

## Features

- Regular expression search via `@term/base/regex` and literal search with `--fixed` (`-F`)
- Case-insensitive (`-i`), inverted (`-v`), count-only (`-c`), file-list (`-l`), `--max`, and `--ext` filters
- Surrounding context lines (`-C <n>` / `--context <n>`) with deduplicated windows and `--` block separators
- Deterministic sorted directory traversal skipping `.git`, `node_modules`, `host`, `target`, and binary or non-UTF-8 files
- Standard POSIX exit codes (`0` when matches are found, `1` when none match, `2` on invalid usage or missing paths)
- Build-time proven `rule` laws and list-bounds checks verified by `term hold`
- Native Rust binary compilation with identical output across Node and Rust

## Compared with grep and ripgrep

Seek provides familiar `grep` and `ripgrep` CLI flags and exit codes in pure Term with zero external dependencies, build-time verified bounds and invariants, and single-command native Rust binary compilation.

## What to read in the code

- [`code/boot.tree`](./code/boot.tree) handles CLI argument parsing, usage help, exit codes (`0`/`1`/`2`), and result output.
- [`code/matcher.tree`](./code/matcher.tree) defines `search-options`, `match-line`, and `file-result`, regex and literal matching, context window clamping, and proven `rule` laws.
- [`code/walk.tree`](./code/walk.tree) implements deterministic directory traversal, ignored directory filtering, extension filtering, and NUL/UTF-8 binary file detection.
- [`test/seek.tree`](./test/seek.tree) tests literal, regex, case-insensitive, inverted, context, summary, CLI argument parsing, and filesystem traversal behavior.

## Commands

```
term run
term test
term hold
term make code/boot.tree --emit rust --build
```

## Examples

```
seek "task\s+\w+" code
seek -F -i "search-options" --ext tree .
seek -C 1 -c "context" code
seek -l --max 1 "boot" .
```
