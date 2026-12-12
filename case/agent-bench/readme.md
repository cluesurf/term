# Term Agent Benchmark (`case/agent-bench/`)

Contamination-safe, cold-prompt empirical LLM benchmark measuring how reliably coding models write, repair, and formally verify **Term** code compared against controlled **TypeScript** and **Rust** baselines on the same 60 graded tasks.

## Protocol and Anti-Bias Rules

1. **Cold prompt only**: For Term runs, the model receives **only** the output of `term teach --print` (`<= 2,500` tokens), zero repository access, zero few-shot cherry-picking, and zero hidden retries.
2. **Controlled 1-to-1 baselines**: Every task ships an equivalent TypeScript (`reference.ts`) and Rust (`reference.rs`) implementation. Category B (`spec-from-nl`) additionally ships executable TypeScript (`oracle.ts`) and Rust (`oracle.rs`) test oracles against identical natural-language specifications.
3. **Anti-circular-trust separation (`--lock-specs`)**: Category D (`verified-systems`) separates human-owned `spec.term` contracts from agent-authored `reference.term` implementations and proofs. The runner enforces SHA-256 spec immutability so a candidate cannot weaken preconditions, postconditions, or types to pass `term prove`.
4. **Exact BPE token accounting**: Every prompt, first draft, and repair turn is tokenized locally with `gpt-tokenizer` (`o200k_base` and `cl100k_base`), reporting both first-draft tokens and total tokens-to-passing.
5. **Pre-spend oracle gate**: `verify-oracles.ts` verifies all 60 reference implementations, all 60 executable Term oracles, all 15 Category B TypeScript/Rust oracles, and all 15 Category C broken failure fixtures locally before spending any API tokens.

## Task Suite (60 Tasks = 4 Categories x 15 Tasks)

| Category | IDs | Count | What It Measures |
| --- | --- | ---: | --- |
| **`spec-given`** | `A01`–`A15` | 15 | Syntax, type, and contract learnability when human-authored signatures and `have`/`must`/`down` contracts are provided (`stub.term`). |
| **`spec-from-nl`** | `B01`–`B15` | 15 | End-to-end authoring from natural-language specifications only, evaluated apples-to-apples across Term, TypeScript, and Rust. |
| **`iterative-repair`** | `C01`–`C15` | 15 | Convergence `C(1) -> C(2) -> C(3)` on 15 deliberately broken Term programs covering top LLM failure modes, comparing raw JSON diagnostics vs `term check --fix` (`sure` auto-fix) + diagnostics. |
| **`verified-systems`** | `D01`–`D15` | 15 | Multi-function verified tasks requiring bounds-check elision, safe division, `down` termination, inductive `rule` proofs, kernel dependent proofs, `--sandbox pure` / attenuated capability isolation, parameterized SQL, allowlisted command plans, and `--lock-specs` immutability. |

## Metrics Reported

Every run writes a timestamped JSONL transcript and a Markdown summary report under `results/`:

- **Unbiased `pass@1`** (and `pass@k` when `--samples > 1`),
- **Repair convergence `C(1) -> C(2) -> C(3)`** (raw diagnostics vs `--with-fix`),
- **Failure taxonomy**:
  - `parse` (tree structure, indentation, unexpected node, legacy `/` member syntax),
  - `type-or-effect` (type mismatch, unknown name/field, non-exhaustive `sift`, `effect-error`, `missing-back`, `sandbox/*`),
  - `proof` (`unproven`, `invalid-proof`, `unchecked-hold`, `non-terminating`, `--lock-specs` violation),
  - `runtime-wrong-answer` (compiles and proves cleanly, but fails runtime oracle assertions),
- **Exact token spend** (`o200k_base` and `cl100k_base`): system spec tokens, first-draft output tokens, and total tokens-to-passing across repair rounds.

## Local Oracle Verification (Zero API Spend)

Run the deterministic local oracle gate before running any LLM provider:

```sh
node --experimental-strip-types case/agent-bench/verify-oracles.ts
```

Optional flags:

- `--line <path-to-line.js>` — point at a specific `host/line.js` build (defaults to `../../host/line.js`, falling back to `TERM_LINE_JS`),
- `--category <id>` — verify one category (`spec-given`, `spec-from-nl`, `iterative-repair`, `verified-systems`),
- `--skip-rust` — skip `rustc` compilation of Category B Rust oracles if `rustc` is unavailable.

## Running Empirical Benchmarks

Dry-run prompt construction and `term teach --print` token budget verification (zero network calls):

```sh
node --experimental-strip-types case/agent-bench/run.ts --dry-run --provider anthropic --model claude-sonnet-4-5
```

Multi-provider execution examples:

```sh
# Anthropic (Term, raw diagnostics vs --with-fix)
ANTHROPIC_API_KEY=... node --experimental-strip-types case/agent-bench/run.ts \
  --provider anthropic --model claude-sonnet-4-5 --language term --rounds 3 --with-fix

# OpenAI (TypeScript baseline on Category B)
OPENAI_API_KEY=... node --experimental-strip-types case/agent-bench/run.ts \
  --provider openai --model gpt-5 --language typescript --category spec-from-nl --rounds 1

# OpenRouter (DeepSeek / Kimi / Qwen)
OPENROUTER_API_KEY=... node --experimental-strip-types case/agent-bench/run.ts \
  --provider openrouter --model deepseek/deepseek-chat --language term --rounds 3 --with-fix

# Local Ollama / llama.cpp with optional GBNF constrained decoding
node --experimental-strip-types case/agent-bench/run.ts \
  --provider llamacpp --model qwen2.5-coder-14b --language term --gbnf --rounds 3
```

## Honest Caveats Template

Every published Markdown summary in `results/` must disclose:

- Exact compiler version (`term --version`) and `term teach --print` token count (`o200k_base` and `cl100k_base`),
- Exact model identifiers, provider endpoints, temperature, max tokens, and sample count `k`,
- Whether `--with-fix` or `--gbnf` constrained decoding was enabled,
- Any tasks with 100% pass across all tested models (saturated tasks) or 0% pass across all models,
- Explicit confirmation of zero hidden retries, zero repository context leakage, and immutable `spec.term` hashes on Category D.
