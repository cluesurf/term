# seek

A fast, read-only recursive file and text search CLI written in pure Term, modeled after `grep` and `ripgrep`.

## Features

- Searches with regular expressions or literal strings
- Supports case-insensitive search, inverted matches, per-file match counts, file-list output, match limits, extension filters, and surrounding context lines
- Traverses directories deterministically while skipping version-control metadata, build folders, and binary files
- Returns standard POSIX exit codes (0 for matches, 1 for no matches, 2 for errors)
- Verifies slice bounds and matcher invariants at build time
- Compiles to a standalone native Rust binary with output matching Node byte for byte

## Project layout

- [`code/boot.tree`](./code/boot.tree) defines the CLI flags, exit codes, and output formatting.
- [`code/matcher.tree`](./code/matcher.tree) implements regex and literal matching, context windows, and compile-time proofs.
- [`code/walk.tree`](./code/walk.tree) handles recursive directory traversal, ignored folders, extension filtering, and binary detection.
- [`test/seek.tree`](./test/seek.tree) tests matching modes, context lines, traversal, and exit codes.

## Sample commands

Install dependencies and inspect all available CLI flags:

```sh
term install
term run -- seek --help
```

Search with regular expressions or literal text:

```sh
term run -- seek "task\s+\w+" code
term run -- seek -F "(a+b)*[0-9]" code
```

Filter by case, extension, counts, matching file paths, context lines, or inverted matches:

```sh
term run -- seek -i -c "options" code
term run -- seek -l "boot" .
term run -- seek --ext tree "back " code
term run -- seek -C 2 "search-file" code/matcher.tree
term run -- seek --invert --max 5 "load " code/boot.tree
```

Check types, sandbox purity, formatting, linting, tests, proofs, and compile a native Rust binary:

```sh
term check code/matcher.tree
term check --sandbox pure code/matcher.tree
term format --check
term lint
term test
term prove
term build code/boot.tree --emit rust --compile
```
