# Term Agent Benchmark (`case/agent-bench/`)

Contamination-safe, cold-prompt empirical LLM benchmark measuring how reliably coding models write, repair, and formally verify **Term** code compared against controlled **TypeScript** and **Rust** baselines on the 15 `spec-from-nl` control tasks.

## Protocol and Anti-Bias Rules

1. **Cold prompt only**: for Term runs, the model receives only the output of `term teach --print` (`<= 2,500` `o200k_base` tokens), zero repository access, zero few-shot cherry-picking, and zero hidden retries.
2. **Controlled 1-to-1 baselines (Category B only)**: Category B (`spec-from-nl`, 15 tasks) ships equivalent TypeScript (`reference.ts`, `oracle.ts`) and Rust (`reference.rs`, `oracle.rs`) fixtures. TypeScript candidates are verified with pinned `tsc --noEmit --strict` alongside isolated runtime execution. Summaries never aggregate 60 Term tasks against 15 non-Term controls.
3. **Category A contract preservation**: every `spec-given` candidate is verified against `stub.term` so deleting or weakening a `have`, `must`, or `down` clause or altering a declared `form`/`task` signature fails closed even if runtime tests pass.
4. **Anti-circular-trust separation (`--lock-specs`) and hidden oracles**: Category D (`verified-systems`) generates owner-controlled `spec-lock.json` manifests outside the candidate workspace and enforces `term prove --lock-specs` (without `--write`) plus independent post-run protected-file SHA-256 verification and required `rule` checks. Prompts provide only `spec.term` and an interface stub (never `oracle.term`).
5. **Honest `--with-fix`, true `pass@k`, and full interaction tokens**: raw round-1 passes, compiler-only `--fix` passes, and post-repair `C(k)` passes are tracked independently, and actual patched code plus diff are fed to the next repair turn. Unbiased per-problem `pass@k` (`1 - choose(n - c, k) / choose(n, k)`) is reported separately from sequential repair `C(k)`. Local `gpt-tokenizer@4.0.0` (`o200k_base` and `cl100k_base`) tokenizes complete per-turn requests, raw completions, and extracted source on every trial including failures, alongside provider-reported token usage.
6. **Sandboxed candidate execution**: candidate Term, TypeScript, and Rust code executes inside isolated `tmp/` workspaces with scrubbed environments (zero model API keys), read-only trusted fixtures, strict wall-clock and output limits, and OS network-disabled confinement (macOS Seatbelt or Linux `bwrap` where available).
7. **Pre-spend oracle gate**: `verify-oracles.ts` verifies all 60 reference implementations, all 60 executable Term oracles, Category A contract locks (with negative contract-drop test), all 15 Category B strict `tsc` + Node + Rust oracles, all 15 Category C broken failure fixtures, and all 15 Category D real `--lock-specs` locks (with negative tamper test) before spending any API tokens.

## Task Suite (60 Tasks = 4 Categories x 15 Tasks)

| Category | IDs | Count | What It Measures |
| --- | --- | ---: | --- |
| **`spec-given`** | `A01` to `A15` | 15 | Syntax, type, and contract learnability when human-authored signatures and `have`/`must`/`down` contracts are provided (`stub.term`) and preserved. |
| **`spec-from-nl`** | `B01` to `B15` | 15 | End-to-end authoring from natural-language specifications only, evaluated apples-to-apples across Term, strict TypeScript (`tsc --noEmit --strict` + Node), and Rust. |
| **`iterative-repair`** | `C01` to `C15` | 15 | Convergence `C(1) -> C(2) -> C(3)` on 15 deliberately broken Term programs covering top LLM failure modes, comparing raw JSON diagnostics vs `term check --fix` (`sure` auto-fix) + diagnostics. |
| **`verified-systems`** | `D01` to `D15` | 15 | Multi-function verified tasks requiring bounds-check elision, safe division, `down` termination, inductive `rule` proofs, kernel dependent proofs, `--sandbox pure` / attenuated capability isolation, parameterized SQL, allowlisted command plans, owner `--lock-specs` immutability, and hidden-oracle grading. |

## Metrics Reported

Every run writes a timestamped JSONL transcript and a Markdown summary report under `results/`:

- **Unbiased `pass@k`** over independent samples `n` (raw draft before `--fix` vs round 1 final),
- **Sequential repair convergence `C(1)`, `C(2)`, `C(3)`** (only reporting rounds actually executed, with raw vs compiler-only `--fix` separated),
- **Per-category breakdown** (keeping the 15 `spec-from-nl` cross-language controls strictly separated from the full 60-task Term suite),
- **Failure taxonomy**:
  - `parse` (tree structure, indentation, unexpected node, legacy `/` member syntax),
  - `type-or-effect` (type mismatch, unknown name/field, non-exhaustive `sift`, `effect-error`, `missing-back`, `sandbox/*`, altered stub signatures),
  - `proof` (`unproven`, `invalid-proof`, `unchecked-hold`, `non-terminating`, `--lock-specs` violation, weakened `have`/`must`/`down`, missing required `rule`),
  - `runtime-wrong-answer` (compiles and proves cleanly, but fails hidden runtime oracle assertions),
- **Full interaction token accounting** (`o200k_base`, `cl100k_base`, and provider-reported usage): system spec tokens, per-turn full request tokens, raw completion tokens, extracted source tokens, and totals across all trials including failures.

## Local Oracle Verification (Zero API Spend)

Install pinned `gpt-tokenizer@4.0.0` and `typescript@5.9.3` in `case/agent-bench/` (or set `GPT_TOKENIZER_DIR`), then run the deterministic local oracle gate before running any LLM provider:

```sh
node --experimental-strip-types case/agent-bench/verify-oracles.ts
```

Optional flags:

- `--line <path-to-line.js>`: point at a specific `host/line.js` build (defaults to `../../host/line.js`, falling back to `TERM_LINE_JS`),
- `--category <id>`: verify one category (`spec-given`, `spec-from-nl`, `iterative-repair`, `verified-systems`),
- `--task <id>`: verify one task (e.g. `D01`),
- `--skip-rust`: skip `rustc` compilation of Category B Rust oracles if `rustc` is unavailable.

## Running Empirical Benchmarks

Dry-run prompt construction and `note/authoring-prompt.md` / `term teach --print` token budget verification (zero network calls):

```sh
node --experimental-strip-types case/agent-bench/run.ts --dry-run --provider anthropic --model claude-sonnet-4-5
```

Multi-provider execution examples:

```sh
# Anthropic (Term, raw diagnostics vs --with-fix)
ANTHROPIC_API_KEY=... node --experimental-strip-types case/agent-bench/run.ts \
  --provider anthropic --model claude-sonnet-4-5 --language term --rounds 3 --with-fix

# OpenAI (TypeScript strict baseline on Category B)
OPENAI_API_KEY=... node --experimental-strip-types case/agent-bench/run.ts \
  --provider openai --model gpt-5 --language typescript --category spec-from-nl --rounds 1

# OpenRouter (DeepSeek / Kimi / Qwen)
OPENROUTER_API_KEY=... node --experimental-strip-types case/agent-bench/run.ts \
  --provider openrouter --model deepseek/deepseek-chat --language term --rounds 3 --with-fix

# Local llama.cpp with strict GBNF constrained decoding (fails closed if grammar unavailable)
node --experimental-strip-types case/agent-bench/run.ts \
  --provider llamacpp --model qwen2.5-coder-14b --language term --gbnf --rounds 3
```

## Honest Caveats Template

Every published Markdown summary in `results/` discloses:

- Exact compiler version (`term --version`) and `term teach --print` token count (`o200k_base` and `cl100k_base`),
- Exact model identifiers, provider endpoints, temperature, max tokens, sample count `n`, and isolation provider,
- Whether `--with-fix` or `--gbnf` (requested, transmitted, confirmed) was enabled,
- Per-category pass rates keeping the 15 `spec-from-nl` controls strictly separate from the 60-task Term totals,
- Explicit confirmation of zero hidden retries, zero repository context leakage, Category A stub contract locks, Category B strict `tsc`, and Category D owner `--lock-specs` + hidden-oracle grading.
