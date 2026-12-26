# repo-audit

A zero-`unsafe`, capability-checked codebase policy auditor written in pure Fate 4.0+.

`repo-audit` walks `.fate` source trees through a narrow read-only `source-reader` capability mask, extracts declarations, module imports, required capabilities, and checked defects in a single linear pass, enforces refinement bounds on file count and directory depth, and emits either Markdown or deterministic JSON through Fate's declarative `lace` streaming DSL.

## Quickstart

From inside `case/repo-audit/`:

```sh
fate test
fate prove
fate build --environment rust
fate run -- . --format markdown --maximum-files 200 --maximum-depth 6
```

Run in strict JSON mode for CI gates (exits `1` when any policy violation is found):

```sh
fate run -- . --format json --strict --allowed-capabilities source-reader
```

## Architecture

| File | Responsibility | Ambient authority |
| --- | --- | --- |
| [`deck.fate`](./deck.fate) | Package manifest and capability metadata | None |
| [`code/scan.fate`](./code/scan.fate) | Narrow `source-reader` mask, `audit-defect`, `lead`/`land` bounds, linear policy analyzer | None (pure + injected `source-reader`) |
| [`code/report.fate`](./code/report.fate) | Declarative `lace` streaming Markdown and RFC 8259 JSON formatters | None (pure) |
| [`code/base.fate`](./code/base.fate) | Declarative CLI (`hook repo-audit`) and read-only `disk-source-reader` adapter | Read-only filesystem only |
| [`test/scan.fate`](./test/scan.fate) | Deterministic `test`/`want` suite injecting `memory-source-reader` | None (zero disk I/O) |

## Policy Rules

| Code | Severity | Check |
| --- | --- | --- |
| `CAP001` | `violation` | Rejects `mark unsafe` escapes when `forbid-unsafe` is enabled |
| `CAP002` | `violation` | Rejects inline host blocks (`role rust`, `role typescript`, `case node`, and peers) |
| `CAP003` | `violation` | Rejects bare string `halt '...'` calls in favor of typed `mold ... like defect` |
| `CAP004` | `violation` | Rejects `need <capability>` declarations outside `--allowed-capabilities` |
| `CAP005` | `warning` | Flags `feed host` authority inside non-entry tasks |
| `CAP006` | `warning` | Flags unchecked `like dynamic` annotations |
