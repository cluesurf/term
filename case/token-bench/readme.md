# Term BPE Token Efficiency Benchmark

<!-- Generated directly from case/token-bench/results.json by case/token-bench/render-readme.ts. Do not hand-edit numbers. -->

Exact BPE reference-source length benchmark comparing four measured Term variants (`term-base.term`, `term-round1.term`, `term-concise.term`, and `term-round3.term`) against TypeScript, Rust, Python, and Vera across 15 tasks in 5 categories.

All token counts use exact OpenAI BPE encoders from `gpt-tokenizer@4.0.0` (`o200k_base` primary and `cl100k_base` secondary). Every Term file across all four checked variants (**60 / 60** Term files total) is verified live with `host/line.js check`.

## Headline Totals

| Implementation | `o200k_base` Tokens | vs TypeScript (`o200k`) | `cl100k_base` Tokens | vs TypeScript (`cl100k`) | Chars | Lines | `line.js check` |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Python | 1,413 | `0.884x` | 1,410 | `0.886x` | 5,878 | 197 | n/a |
| **Term (Round 3 measured)** | **1,591** | **`0.996x`** | **1,591** | **`0.999x`** | **6,182** | **248** | **15 / 15 PASS** |
| TypeScript | 1,598 | `1.000x` | 1,592 | `1.000x` | 6,126 | 199 | n/a |
| Rust | 1,688 | `1.056x` | 1,673 | `1.051x` | 6,642 | 229 | n/a |
| **Term (Round 2 idiomatic)** | **1,791** | **`1.121x`** | **1,791** | **`1.125x`** | **6,915** | **290** | **15 / 15 PASS** |
| Term (Round 1 baseline) | 2,065 | `1.292x` | 2,065 | `1.297x` | 7,968 | 417 | 15 / 15 PASS |
| Vera | 2,350 | `1.471x` | 2,344 | `1.472x` | 7,460 | 304 | n/a |
| Term (`base` verbose spelling) | 2,689 | `1.683x` | 2,689 | `1.689x` | 11,022 | 546 | 15 / 15 PASS |

## Paired Comparison vs TypeScript (`o200k_base`)

Measured Round 3 Term (`1,591` `o200k_base` tokens, `1,591` `cl100k_base`) compared task by task against TypeScript (`1,598` `o200k_base`, `1,592` `cl100k_base`):

- **Aggregate difference**: `-7` tokens (`-0.44%`, ratio `0.996x` TS on `o200k_base` and `0.999x` TS on `cl100k_base`).
- **Task win/loss split**: Term is shorter on **6** tasks, longer on **9** tasks, with a paired **median difference of `+6` tokens**.
- **Distribution sensitivity**: on the first 9 algorithmic tasks, the sum of paired differences is `+60` tokens. The largest Term saving is `11-cli-command` (`-73` tokens, declarative CLI hook vs hand-written parser), while the largest extra cost is `14-sorted-check` (`+78` tokens, termination-checked recursive proof vs unchecked loop).
- **Tokenizer consistency**: Term matches `o200k_base` and `cl100k_base` identically (`1,591` vs `1,591`) because plain English keywords tokenize as single entries in both vocabularies, avoiding sigil fragmentation.
- **Teaching prompt overhead (reported separately)**: The cold authoring prompt (`note/authoring-prompt.md` / `term teach --print`) measures **2,481 `o200k_base` tokens** (**2,473 `cl100k_base` tokens**, 9,008 characters), strictly under the 2,500-token ceiling. First-draft source length does not establish overall agent efficiency on its own, because a model must also hold the authoring spec, library signatures, compiler diagnostics, and repair turns in context. See [`case/agent-bench/`](../agent-bench/readme.md) for end-to-end interaction token accounting.

## Category Totals

Exact `o200k_base` token counts summed across the 3 tasks in each category, followed by grand totals under both `o200k_base` and `cl100k_base`:

| Category | Term `base` | Term R1 | Term R2 | Term R3 (measured) | TypeScript | Rust | Python | Vera |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Pure math and contracts | 243 | 165 | 159 | 148 | 128 | 131 | 106 | 205 |
| ADTs and pattern matching | 760 | 603 | 514 | 480 | 468 | 470 | 511 | 534 |
| Collections and algorithms | 492 | 346 | 278 | 264 | 236 | 278 | 204 | 544 |
| Application and DSLs | 589 | 513 | 443 | 331 | 433 | 505 | 310 | 605 |
| Verified and proof-bearing code | 605 | 438 | 397 | 368 | 333 | 304 | 282 | 462 |
| **All 15 Tasks (`o200k_base`)** | **2,689** | **2,065** | **1,791** | **1,591** | **1,598** | **1,688** | **1,413** | **2,350** |
| **All 15 Tasks (`cl100k_base`)** | **2,689** | **2,065** | **1,791** | **1,591** | **1,592** | **1,673** | **1,410** | **2,344** |

## Per-Task Matrix (`o200k_base`)

Exact `o200k_base` tokens per task (`R3 - TS` is the paired difference against TypeScript, and `R2 -> R3` is the measured Round 2 to Round 3 delta):

| Task | Category | `base` | R1 | R2 | R3 (measured) | TS | Rust | Python | Vera | `R3 - TS` | `R2 -> R3` |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `01-safe-divide` | math-contracts | 57 | 43 | 43 | 38 | 50 | 42 | 40 | 58 | -12 | -5 |
| `02-clamp-upper` | math-contracts | 83 | 56 | 52 | 48 | 25 | 37 | 24 | 60 | +23 | -4 |
| `03-sum-even` | math-contracts | 103 | 66 | 64 | 62 | 53 | 52 | 42 | 87 | +9 | -2 |
| `04-expr-eval` | adt-matching | 202 | 158 | 155 | 147 | 141 | 119 | 162 | 143 | +6 | -8 |
| `05-result-chain` | adt-matching | 318 | 265 | 215 | 193 | 183 | 179 | 167 | 218 | +10 | -22 |
| `06-state-transition` | adt-matching | 240 | 180 | 144 | 140 | 144 | 172 | 182 | 173 | -4 | -4 |
| `07-binary-search` | collections-algorithms | 216 | 145 | 130 | 128 | 112 | 124 | 96 | 279 | +16 | -2 |
| `08-word-count` | collections-algorithms | 135 | 99 | 74 | 66 | 59 | 72 | 50 | 116 | +7 | -8 |
| `09-dedup-ordered` | collections-algorithms | 141 | 102 | 74 | 70 | 65 | 82 | 58 | 149 | +5 | -4 |
| `10-http-route` | application-dsl | 284 | 253 | 224 | 124 | 147 | 174 | 142 | 289 | -23 | -100 |
| `11-cli-command` | application-dsl | 230 | 185 | 147 | 146 | 219 | 240 | 121 | 205 | -73 | -1 |
| `12-ui-card` | application-dsl | 75 | 75 | 72 | 61 | 67 | 91 | 47 | 111 | -6 | -11 |
| `13-bounded-index` | verified-proofs | 184 | 129 | 119 | 110 | 97 | 98 | 84 | 143 | +13 | -9 |
| `14-sorted-check` | verified-proofs | 235 | 153 | 143 | 139 | 61 | 56 | 43 | 189 | +78 | -4 |
| `15-sandbox-fetch` | verified-proofs | 186 | 156 | 135 | 119 | 175 | 150 | 155 | 130 | -56 | -16 |

## Construct Hotspot Breakdown (`o200k_base`)

Every decoded `o200k_base` token across all 15 measured Term files is attributed to one syntactic bucket so the bucket sum equals `100.0%` of total tokens (`1,591` in Round 3):

| Syntactic Bucket | Term `base` | Term R1 | Term R2 | Term R3 (measured) | R3 Share | `base -> R3` Delta |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `expressions_identifiers` | 703 | 767 | 724 | 688 | 43.2% | -15 |
| `whitespace_indent` | 1,021 | 636 | 478 | 396 | 24.9% | -625 |
| `type_annotations` | 235 | 235 | 235 | 193 | 12.1% | -42 |
| `imports_declarations` | 126 | 126 | 76 | 72 | 4.5% | -54 |
| `control_flow` | 114 | 65 | 67 | 69 | 4.3% | -45 |
| `adt_matching` | 72 | 66 | 59 | 51 | 3.2% | -21 |
| `construction_binding` | 320 | 75 | 62 | 40 | 2.5% | -280 |
| `param_declarations` | 44 | 44 | 45 | 39 | 2.5% | -5 |
| `returns` | 46 | 43 | 37 | 35 | 2.2% | -11 |
| `contracts_proofs` | 8 | 8 | 8 | 8 | 0.5% | 0 |
| **Total (`o200k_base`)** | **2,689** | **2,065** | **1,791** | **1,591** | **100.0%** | **-1098 (-40.8%)** |

## Historical Round 3 What-If Projections vs Measured Round 3

Before the Round 3 syntax features shipped, `measure.mjs` evaluated deterministic regex projections on top of the Round 2 files, projecting `1,599` tokens for P1 to P5. The actual implemented and checked `term-round3.term` files measure **1,591** `o200k_base` tokens (`15 / 15 PASS`), **8 tokens lower** than the regex projection.

| Rank | Historical Proposal | Projected Delta (`o200k`) | % vs R2 | Projected Total | Projected vs TS | Tasks Hit |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 1 | `P1-bare-collection-types` | -38 | -2.12% | 1,753 | `1.097x` | 7 / 15 |
| 2 | `P2-inline-make-records` | -55 | -3.07% | 1,736 | `1.086x` | 3 / 15 |
| 3 | `P3-grouped-takes-and-inline-load` | -64 | -3.57% | 1,727 | `1.081x` | 9 / 15 |
| 4 | `P4-compact-value-fork-with-proofs` | -39 | -2.18% | 1,752 | `1.096x` | 10 / 15 |
| 5 | `P5-inline-case-destructure` | -16 | -0.89% | 1,775 | `1.111x` | 3 / 15 |
| 6 | `P6-colon-type-annotations` | -49 | -2.74% | 1,742 | `1.090x` | 15 / 15 |
| - | **Combined P1 to P5 (historical projection)** | **-192** | **-10.72%** | **1,599** | **`1.001x`** | **15 / 15** |
| - | Combined P1 to P6 (upper-bound reference only) | -237 | -13.23% | 1,554 | `0.972x` | 15 / 15 |

## Method and Honest Caveats

1. **Zero comments in benchmarked source files**: all 120 task files omit comments so prose comments cannot distort code token counts.
2. **Reference source length only**: this benchmark measures hand-authored reference source length, excluding teaching prompts, compiler diagnostics, and repair turns. No universal language ranking follows from source length alone.
3. **Semantic equivalence vs static enforcement**: TypeScript, Rust, and Python use runtime guards or unchecked loops (`01-safe-divide`, `02-clamp-upper`, `13-bounded-index`, `14-sorted-check`), whereas Term and Vera carry static contracts (`have`/`must`/`down` and `requires`/`ensures`/`decreases`).
4. **Compiler checks**: all 60 Term files (60/60 passing) are checked live by `host/line.js check`. Non-Term reference files were inspected manually and are not executed inside `measure.mjs`.
5. **End-to-end agent evaluation**: cold-prompt `pass@k`, iterative repair `C(k)`, and full request-plus-response interaction tokens live in [`case/agent-bench/`](../agent-bench/readme.md).

## Reproducing

Run the full measurement and 60-file Term compiler verification, then regenerate this README from `results.json`:

```sh
node case/token-bench/measure.mjs
node --experimental-strip-types case/token-bench/render-readme.ts
```

Run fast tokenization only (skipping `line.js check`):

```sh
node case/token-bench/measure.mjs --skip-check
node --experimental-strip-types case/token-bench/render-readme.ts
```
