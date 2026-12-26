# Offline Fate Playground

A self-contained single-file HTML playground for exploring Fate 4.0+ syntax, typed capabilities, refinement bounds, checked defects, declarative `lace` emitters, and safe multi-target output with zero external network requests and zero build step.

## Open Locally

Open [`playground.html`](./playground.html) directly in any browser via `file://` or double-click it from your file manager.

Everything runs locally in the page with zero CDNs, zero external scripts, zero external stylesheets, and zero telemetry.

## Included Presets

| Preset | Source | Focus |
| --- | --- | --- |
| Typed Effects | [`examples/typed-effects.fate`](./examples/typed-effects.fate) | Narrow `mask` interfaces, `need` propagation, deterministic `feed` test layers |
| Refinements | [`examples/refinements.fate`](./examples/refinements.fate) | `lead` preconditions, `land` postconditions, `fall` measures, `rule` laws |
| Checked Defects | [`examples/checked-defects.fate`](./examples/checked-defects.fate) | `mold ... like defect`, structured `halt`, exhaustive `sift` |
| Declarative Lace | [`examples/declarative-lace.fate`](./examples/declarative-lace.fate) | Streaming `lace` formatting with declarative `indent` and `line` |
| Zero-Rc Rust | [`examples/zero-rc-rust.fate`](./examples/zero-rc-rust.fate) | Pure linear algorithm lowering to safe zero-`Rc` Rust, TypeScript, and C header |

## Regenerate `playground.html`

After editing any file under `case/play/examples/` or updating the generator:

```sh
node task/build-offline-playground.mjs
```

## Optional Local WASM Compiler Hook

By default, the playground uses its embedded instant JavaScript Fate 4.0+ tokenizer, indentation-tree analyzer, capability/exhaustiveness checker, and Rust/TypeScript/C emitter preview so `file://` works everywhere immediately.

If you have a local compiled Fate `.wasm` compiler bundle on disk, click **Load local `.wasm`** in the toolbar (or set `window.FATE_LOCAL_WASM_URL` to a relative local path when served over localhost) to attach it without making any remote network request.
