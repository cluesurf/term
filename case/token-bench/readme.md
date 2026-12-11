# Term BPE Token Efficiency Benchmark

Exact BPE token benchmark comparing Term (`base`, Round 1 concise, Round 2 idiomatic concise, and Round 3 projected micro-proposals) against TypeScript, Rust, Python, and Vera across 15 runnable tasks in 5 categories.

All token counts use exact OpenAI BPE encoders from `gpt-tokenizer@4.0.0` (`o200k_base` primary and `cl100k_base` secondary). Every Term file across all three checked rounds (`term-base.term`, `term-round1.term`, and `term-concise.term`, 45 files total) is compiled live with `host/line.js check` and verified at `45 / 45` passing.

## Headline Totals

| Implementation | `o200k_base` Tokens | vs TypeScript (`o200k`) | `cl100k_base` Tokens | vs TypeScript (`cl100k`) | Chars | Lines | `line.js check` |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **Python** | 1,413 | `0.88x` | 1,410 | `0.89x` | 5,878 | 197 | n/a |
| **TypeScript** | 1,598 | `1.00x` | 1,592 | `1.00x` | 6,126 | 199 | n/a |
| **Term (Round 3 projected P1 to P5)** | **1,599** | **`1.00x`** | **1,599** | **`1.00x`** | **6,232** | **246** | projected |
| **Rust** | 1,688 | `1.06x` | 1,673 | `1.05x` | 6,642 | 229 | n/a |
| **Term (Round 2 idiomatic 3.5.0)** | **1,791** | **`1.12x`** | **1,791** | **`1.13x`** | **6,899** | **290** | **15 / 15 PASS** |
| **Term (Round 1 baseline 3.5.0)** | 2,065 | `1.29x` | 2,065 | `1.30x` | 7,956 | 417 | 15 / 15 PASS |
| **Vera** | 2,350 | `1.47x` | 2,344 | `1.47x` | 7,460 | 304 | n/a |
| **Term (`base` verbose spelling)** | 2,689 | `1.68x` | 2,689 | `1.69x` | 11,010 | 546 | 15 / 15 PASS |

Key takeaways from the exact measurements:

1. **Retiring verbose `base` spelling recovers 33.4% of tokens immediately.** Verbose `call` / `read` / `send back` / `hook test` / `hook hold` costs `2,689` tokens (`1.68x` TypeScript, even heavier than Vera at `2,350`), whereas Round 2 idiomatic Term 3.5.0 drops to `1,791` tokens (`1.12x` TypeScript) with zero compiler changes required.
2. **Round 1 to Round 2 idiomatic refactoring saves 274 tokens (-13.3%) on existing Term 3.5.0.** Using already-shipping features (`hold back x`, `back sift`, dot-methods `counts.has`/`counts.set`/`items.push`, `increment`/`decrement`, `walk size`, `make(form, bind(...))`, and single-line `view span, text '...'`) cuts line count from `417` to `290` while keeping `15 / 15` passing `line.js check`.
3. **Term matches `o200k_base` and `cl100k_base` identically (`1,791` vs `1,791`).** Plain English keywords (`task`, `take`, `like`, `fork`, `hold`, `miss`, `sift`, `case`, `walk`, `back`, `have`, `must`, `down`) tokenize as single vocabulary entries in both encodings, avoiding the sigil fragmentation that pushes Vera (`@Array<Int>.0`) to `2,350` tokens (`+31.2%` above Round 2 Term).
4. **Five pure-Term micro-proposals (Round 3 P1 to P5) close the gap to `1.00x` TypeScript (`1,599` vs `1,598`) and beat Rust (`1,688`) by 5.3%** without introducing colons, braces, or punctuation soup.

## Category Totals

Exact `o200k_base` token counts summed across the 3 tasks in each category:

| Category | Term `base` | Term Round 1 | Term Round 2 | Term Round 3 (P1..P5) | TypeScript | Rust | Python | Vera |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Pure math and contracts | 243 | 165 | 159 | 141 | 128 | 131 | 106 | 205 |
| ADTs and pattern matching | 760 | 603 | 514 | 474 | 468 | 470 | 511 | 534 |
| Collections and algorithms | 492 | 346 | 278 | 255 | 236 | 278 | 204 | 544 |
| Application and DSLs | 589 | 513 | 443 | 373 | 433 | 505 | 310 | 605 |
| Verified and proof-bearing code | 605 | 438 | 397 | 356 | 333 | 304 | 282 | 462 |
| **All 15 Tasks** | **2,689** | **2,065** | **1,791** | **1,599** | **1,598** | **1,688** | **1,413** | **2,350** |

## Per-Task Matrix

Exact `o200k_base` tokens per task (`Delta R1->R2` and `Delta R2->R3` show verified and projected savings):

| Task | Category | `base` | R1 | R2 | R3 (P1..P5) | TS | Rust | Python | Vera | `R1->R2` | `R2->R3` |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `01-safe-divide` | math-contracts | 57 | 43 | 43 | 38 | 50 | 42 | 40 | 58 | 0 | -5 |
| `02-clamp-upper` | math-contracts | 83 | 56 | 52 | 44 | 25 | 37 | 24 | 60 | -4 | -8 |
| `03-sum-even` | math-contracts | 103 | 66 | 64 | 59 | 53 | 52 | 42 | 87 | -2 | -5 |
| `04-expr-eval` | adt-matching | 202 | 158 | 155 | 147 | 141 | 119 | 162 | 143 | -3 | -8 |
| `05-result-chain` | adt-matching | 318 | 265 | 215 | 187 | 183 | 179 | 167 | 218 | -50 | -28 |
| `06-state-transition` | adt-matching | 240 | 180 | 144 | 140 | 144 | 172 | 182 | 173 | -36 | -4 |
| `07-binary-search` | collections-algorithms | 216 | 145 | 130 | 122 | 112 | 124 | 96 | 279 | -15 | -8 |
| `08-word-count` | collections-algorithms | 135 | 99 | 74 | 63 | 59 | 72 | 50 | 116 | -25 | -11 |
| `09-dedup-ordered` | collections-algorithms | 141 | 102 | 74 | 70 | 65 | 82 | 58 | 149 | -28 | -4 |
| `10-http-route` | application-dsl | 284 | 253 | 224 | 169 | 147 | 174 | 142 | 289 | -29 | -55 |
| `11-cli-command` | application-dsl | 230 | 185 | 147 | 143 | 219 | 240 | 121 | 205 | -38 | -4 |
| `12-ui-card` | application-dsl | 75 | 75 | 72 | 61 | 67 | 91 | 47 | 111 | -3 | -11 |
| `13-bounded-index` | verified-proofs | 184 | 129 | 119 | 107 | 97 | 98 | 84 | 143 | -10 | -12 |
| `14-sorted-check` | verified-proofs | 235 | 153 | 143 | 133 | 61 | 56 | 43 | 189 | -10 | -10 |
| `15-sandbox-fetch` | verified-proofs | 186 | 156 | 135 | 116 | 175 | 150 | 155 | 130 | -21 | -19 |

## Construct Hotspot Breakdown

Every decoded `o200k_base` token across all 15 Term files is attributed to one syntactic bucket so the bucket sum equals `100.0%` of total tokens:

| Syntactic Bucket | Term `base` | Term Round 1 | Term Round 2 | Round 2 Share | `base -> R2` Delta |
| --- | ---: | ---: | ---: | ---: | ---: |
| `expressions_identifiers` | 703 | 767 | 724 | 40.4% | +21 |
| `whitespace_indent` | 1,021 | 636 | 478 | 26.7% | -543 |
| `type_annotations` | 235 | 235 | 235 | 13.1% | 0 |
| `imports_declarations` | 126 | 126 | 76 | 4.2% | -50 |
| `control_flow` | 114 | 65 | 67 | 3.7% | -47 |
| `construction_binding` | 320 | 75 | 62 | 3.5% | -258 |
| `adt_matching` | 72 | 66 | 59 | 3.3% | -13 |
| `param_declarations` | 44 | 44 | 45 | 2.5% | +1 |
| `returns` | 46 | 43 | 37 | 2.1% | -9 |
| `contracts_proofs` | 8 | 8 | 8 | 0.4% | 0 |
| **Total (`o200k_base`)** | **2,689** | **2,065** | **1,791** | **100.0%** | **-898 (-33.4%)** |

Why `whitespace_indent` dominates Term's overhead (`26.7%` of Round 2 tokens, down from `38.0%` in `base`): under both `o200k_base` and `cl100k_base`, every indented line costs two pure whitespace tokens (`\n` plus leading spaces because the final space merges with the following word). Every eliminated vertical line saves two whitespace tokens plus any repeated head keyword (`take`, `find`, `like`, `bind`, `back`), worth 3 to 5 BPE tokens per line. Conversely, Term's erased proof keywords (`have`, `must`, `down`, `mark`) cost only `8` tokens (`0.4%`) across the entire 15-task suite.

## Round 1 to Round 2 Verified Wins

Every Round 2 optimization compiles cleanly on Term 3.5.0 today (`15 / 15` pass `line.js check`):

1. **Single-line branch arms (`hold back x`, `miss back y`, `hold save ...`)** saved lines across 10 tasks without losing readability.
2. **Native collection dot-methods (`counts.has`, `counts.get`, `counts.set`, `unique.push`, `lines.join`)** eliminated 50 import tokens in `08-word-count`, `09-dedup-ordered`, and `10-http-route`.
3. **Value-position `back sift` (`04-expr-eval`, `05-result-chain`)** removed repeated `back` keywords inside match arms.
4. **Built-in unary `increment` and `decrement` (`07-binary-search`, `08-word-count`, `14-sorted-check`)** replaced `add(x, 1)` and `subtract(x, 1)` cleanly.
5. **Declarative `walk size` and `make list(...)` (`11-cli-command`, `15-sandbox-fetch`)** replaced manual index loops and temporary list builders.
6. **Single-line `make(form, bind(...))` and `view tag, text '...'` (`10-http-route`, `12-ui-card`)** collapsed vertical ceremony on short constructors and leaf views.

## Round 3 Ranked Compiler Proposals

Deterministic what-if transforms applied directly to the 15 verified Round 2 `term-concise.term` files and re-tokenized with exact `o200k_base` and `cl100k_base`:

| Rank | Proposal | Saved (`o200k`) | % vs R2 | Projected Total | vs TS | Tasks Hit | Readability | Compiler Complexity | Ambiguity Risk | Recommendation |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- | --- | --- | --- |
| 1 | **P1: Bare collection types (`like list number`, `like hash text number`)** | -38 | -2.1% | 1,753 | `1.10x` | 7 / 15 | High | Tiny (~12 lines) | Very low | **Ship now** |
| 2 | **P3: Grouped `take` and inline `load mod, find a, b`** | -64 | -3.6% | 1,727 | `1.08x` | 9 / 15 | High | Small (~30 lines) | Very low | **Ship now** |
| 3 | **P2: Lean inline `make` (`make ok(v)`, `make response(status 200, body 'ok')`)** | -55 | -3.1% | 1,736 | `1.09x` | 3 / 15 | High | Small (~25 lines) | Low | **Ship now** |
| 4 | **P4: Value-position `fork` proof propagation and compact arms** | -39 | -2.2% | 1,752 | `1.10x` | 10 / 15 | High | Medium (~40 lines) | Low | **Ship next** |
| 5 | **P5: Inline `case` destructuring (`case addition, link left, right`)** | -16 | -0.9% | 1,775 | `1.11x` | 3 / 15 | High | Small (~25 lines) | Very low | **Ship next** |
| 6 | **P6: Colon type annotations (`take x: T`)** | -49 | -2.7% | 1,742 | `1.09x` | 15 / 15 | Mixed | High (lexer + grammar) | Medium | **Do not adopt** |
| - | **Combined P1 to P5 (recommended pure Term)** | **-192** | **-10.7%** | **1,599** | **`1.00x`** | **15 / 15** | **High** | **Small to Medium** | **Low** | **Target 3.6.0** |
| - | Combined P1 to P6 (upper bound reference) | -237 | -13.2% | 1,554 | `0.97x` | 15 / 15 | Mixed | High | Medium | Reference only |

See [optimization-findings.md](optimization-findings.md) for exact compiler file/line pointers, concrete proposed diffs, and two live compiler bugs discovered while building this benchmark (`02-clamp-upper` value-fork proof gap and `10-http-route` `hook /path` `parallel-write` lowering error).

## Method and Honest Caveats

1. **Zero comments in benchmarked source files.** All 105 task files omit comments so prose comments cannot distort code token counts.
2. **Semantic equivalence, not identical enforcement.** TypeScript, Rust, and Python use runtime guards or unchecked loops (`01-safe-divide`, `02-clamp-upper`, `13-bounded-index`, `14-sorted-check`), whereas Term and Vera carry static contracts (`have`/`must`/`down` and `requires`/`ensures`/`decreases`). On `14-sorted-check`, Term's recursive termination-checked form (`143` tokens) is compared directly against unchecked `for` loops in TS (`61`), Rust (`56`), and Python (`43`), which is why `verified-proofs` is higher than TS despite Term beating TS on `15-sandbox-fetch` (`135` vs `175`).
3. **Only Term files are compiled by `measure.mjs`.** All 45 Term files are live-verified by `host/line.js check`. TypeScript, Rust, Python, and Vera baselines were authored idiomatically (Vera grounded directly in real `vera/examples/*.vera` programs) and inspected manually, not executed through external toolchains in this runner.
4. **First-draft tokens vs end-to-end tokens.** This benchmark measures clean first-draft token efficiency (Gate 2). Multi-model `pass@1` and total tokens-to-passing including repair retries belong to Gate 6 (`case/agent-bench/`).
5. **`mark base` header note.** `term-base.term` measures verbose `base` spelling without a `mark base` header because `host/line.js` (`3.5.0`) does not yet register `base` in `is-file-mark`. Once `mark base` lands in Gate 1, adding `mark base` adds 2 tokens (`2,689 -> 2,691`, still `1.68x` TS).

## Reproducing

Run the full measurement and 45-file compiler verification:

```sh
node case/token-bench/measure.mjs
```

Run fast tokenization only (skipping `line.js check`):

```sh
node case/token-bench/measure.mjs --skip-check
```
