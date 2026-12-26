# Fate Security Matrix

This document maps CWE Top 25 and key CWE 5.0 vulnerability classes along with the OWASP Top 10 (2025) categories to Fate's concrete language, compiler, standard library, and audit posture. Every claim cites the module in this repository (or the companion `@tool/*` web and security repository) that enforces or audits it, and distinguishes guarantees enforced by the compiler from responsibilities that remain with application authors.

See [THREAT_MODEL.md](../THREAT_MODEL.md) for the three-tier verification architecture and [SECURITY.md](../SECURITY.md) for responsible disclosure.

## Posture Definitions

| Posture | Meaning |
| --- | --- |
| `Structurally Eliminated` | The surface language and managed target semantics provide no primitive that can express the defect in safe Fate code |
| `Compile-Time Proved` | The type checker, effect checker, linearity checker, or proof kernel rejects violating programs before code emission |
| `Audited Searchable Escape` | Possible only through an explicit searchable keyword (`bind` host import, `mark unsafe`) gated by audit passes |
| `Runtime Enforced` | Checked at runtime by standard library wrappers, emitted bounds/overflow guards, or OS sandbox policies |
| `Out of Scope / App Responsibility` | Depends on business logic, deployment architecture, identity policy, or operational configuration |

## Summary Distribution (CWE Matrix Below)

| Posture | Count | Share |
| --- | --: | --: |
| `Structurally Eliminated` | 10 | 33.3% |
| `Compile-Time Proved` | 7 | 23.3% |
| `Audited Searchable Escape` | 5 | 16.7% |
| `Runtime Enforced` | 6 | 20.0% |
| `Out of Scope / App Responsibility` | 2 | 6.7% |
| **Total Mapped Classes** | **30** | **100.0%** |

## CWE Top 25 and CWE 5.0 Coverage Matrix

| CWE | Vulnerability Class | Posture | Mechanism and Code Reference |
| --- | --- | --- | --- |
| CWE-787 | Out-of-bounds Write | `Structurally Eliminated` | Safe Fate exposes no raw pointers or unchecked buffer writes. List and byte writes go through bounds-checked native collections (`deck/compiler/code/compile/rust/`, `deck/base/code/bytes.fate`) |
| CWE-125 | Out-of-bounds Read | `Runtime Enforced` | List indexing emits guarded bounds checks by default (`deck/compiler/code/compile/rust/`) and elides checks only when proven in bounds (`deck/compiler/code/check/inequality.fate`) |
| CWE-416 | Use After Free | `Structurally Eliminated` | Value semantics with affine ownership (`mark sole`), scoped borrows (`@fate/base/loan`), and QTT linear spending (`deck/compiler/code/check/sole/spending.fate`) prevent dangling memory references across all four backends |
| CWE-415 | Double Free | `Structurally Eliminated` | No manual `free` primitive exists in Fate. Linear `sole` resources are consumed at most once (`deck/compiler/code/check/sole/spending.fate`) |
| CWE-476 | NULL Pointer Dereference | `Structurally Eliminated` | Absence is represented explicitly via `maybe` (`some` / `none` in `deck/base/code/maybe.fate`) and exhaustive `sift` pattern matching (`deck/compiler/code/check/patterns.fate`) |
| CWE-119 | Improper Restriction of Operations within Memory Buffer Bounds | `Structurally Eliminated` | All buffers are length-tracked `bytes` or `list` values with no pointer arithmetic (`deck/base/code/bytes.fate`) |
| CWE-120 | Classic Buffer Copy without Checking Size of Input | `Structurally Eliminated` | Text and byte slices allocate or copy according to tracked lengths (`deck/base/code/text.fate`, `deck/base/code/bytes.fate`) |
| CWE-908 | Use of Uninitialized Resource | `Compile-Time Proved` | All bindings and record fields require initialization before use (`deck/compiler/code/check/scope.fate`, `deck/compiler/code/check/inferring/expressions.fate`) |
| CWE-190 | Integer Overflow or Wraparound | `Runtime Enforced` | Arithmetic uses checked integer operations across backends unless a static range proof discharges the bound (`deck/compiler/code/check/inequality.fate`, `deck/compiler/code/compile/rust/`) |
| CWE-362 | Concurrent Execution using Shared Resource with Improper Synchronization (Data Race) | `Compile-Time Proved` | Parallel walks reject outer mutable writes statically (`deck/compiler/code/check/parallel.fate`), capability locality (`shareable`/`scoped`/`exclusive`) is verified statically (`deck/compiler/code/check/effects/layers.fate`), and `mark shared` access is explicit |
| CWE-835 | Loop with Unreachable Exit Condition (Infinite Loop) | `Compile-Time Proved` | Loops and recursive tasks carry termination obligations checked by size-change and measure analysis (`deck/compiler/code/check/termination.fate`, `deck/compiler/code/check/hold/loops.fate`) |
| CWE-79 | Cross-site Scripting (XSS) | `Compile-Time Proved` | `view` lowering automatically escapes interpolated text and attributes (`deck/compiler/code/compile/view/lower.fate` and `@tool/web` HTML escapers). Raw HTML insertion requires explicit opt-in and is flagged by taint analysis (`deck/audit/code/taint-tracking.fate`) |
| CWE-89 | SQL Injection | `Compile-Time Proved` | Structured `query(...)` literals parse through the query grammar mill and bind interpolated expressions strictly as typed parameters (`deck/grammar/code/text/query/`). Dynamic string concatenation into sinks is flagged by `deck/audit/code/taint-tracking.fate` |
| CWE-78 | OS Command Injection | `Audited Searchable Escape` | Process execution requires explicit process capabilities (`deck/base/code/process/`, `deck/compiler/code/check/sandbox.fate`) with argument arrays rather than shell string interpolation, and taint tracking flags untrusted command arguments (`deck/audit/code/taint-tracking.fate`) |
| CWE-77 | Command Injection | `Audited Searchable Escape` | Command invocation is isolated to explicit capability modules and audited by `deck/audit/code/dangerous-import.fate` and `deck/audit/code/taint-tracking.fate` |
| CWE-22 | Improper Limitation of a Pathname to a Restricted Directory (Path Traversal) | `Runtime Enforced` | `deck/base/code/confined-directory.fate` and `deck/base/code/capability/folder.fate` reject empty paths, NUL bytes, backslashes, absolute and drive paths, `..` segments, and symlink escapes before performing I/O |
| CWE-59 | Improper Link Resolution Before File Access (Symlink Following) | `Runtime Enforced` | `confined-directory.fate` and `capability/folder.fate` inspect every component via `lstat` (`path-kind`), canonicalize targets (`resolve-real`), refuse dangling or escaping links, and reject writing through symlink targets |
| CWE-918 | Server-Side Request Forgery (SSRF) | `Runtime Enforced` | `deck/base/code/capability/http.fate` enforces origin allowlists, blocks private and reserved IP ranges, and re-validates every redirect hop |
| CWE-352 | Cross-Site Request Forgery (CSRF) | `Runtime Enforced` | Signed double-submit CSRF token validation, Origin/Referer checks, and SameSite cookie defaults live in the companion `@tool/web` / `@tool/security` middleware packages |
| CWE-94 | Improper Control of Generation of Code (Code Injection) | `Structurally Eliminated` | Fate has no `eval` primitive at runtime. Compile-time macros (`fuse`) and grammar mills (`mine`/`mint`) are expanded statically before emission |
| CWE-502 | Deserialization of Untrusted Data | `Structurally Eliminated` | Fate has no arbitrary object-graph deserialization or gadget-chain instantiation. `fill` and `melt` decode strictly into declared static `form` schemas (`deck/compiler/code/compile/rust/`, `deck/base/code/json.fate`) |
| CWE-20 | Improper Input Validation | `Compile-Time Proved` | Typed schemas, `form` variants, strict `unknown` narrowing, and refinement predicates enforce structural invariants at boundaries (`deck/compiler/code/check/contracts.fate`, `deck/compiler/code/check/inferring/main.fate`) |
| CWE-755 | Improper Handling of Exceptional Conditions | `Compile-Time Proved` | Checked exception propagation tracks every `halt` form statically across call graphs (`deck/compiler/code/check/effects.fate`, `deck/compiler/code/check/returns.fate`) |
| CWE-134 | Use of Externally-Controlled Format String | `Structurally Eliminated` | String interpolation `{expr}` is resolved lexically at compile time with no runtime format-string interpreter (`deck/compiler/code/parser/`) |
| CWE-327 | Use of a Broken or Risky Cryptographic Algorithm | `Audited Searchable Escape` | `@fate/base/cryptography/` wraps vetted platform cryptography libraries (`rustls`, `RustCrypto`, `node:crypto`, Apple `CryptoKit`, JVM `javax.crypto`) in `cipher.fate`, `digest.fate`, `ed25519.fate`, `hmac.fate`, and `derive.fate`. Legacy hashes are marked and auditable via `deck/audit/code/code-scanning.fate` |
| CWE-330 | Use of Insufficiently Random Values | `Structurally Eliminated` | Cryptographic randomness uses OS CSPRNG bindings (`deck/base/code/cryptography/random.fate`) separated from deterministic PRNG utilities (`@fate/base/capability/seeded-random`) |
| CWE-111 | Direct Use of Unsafe JNI / Native FFI | `Audited Searchable Escape` | Native FFI requires explicit host `bind` declarations (`deck/compiler/code/check/sandbox.fate`), binary constructor/export auditing (`deck/audit/code/dock-audit.fate`), SHA-256 shim/header pinning (`verify-shim-pins`), and hardware `MXCSR`/`FPCR` isolation (`FateFloatStateGuard`) |
| CWE-829 | Inclusion of Functionality from Untrusted Control Sphere | `Audited Searchable Escape` | Lockfile SHA-256 and Ed25519 pinning (`deck/package/`), OSV vulnerability matching (`deck/audit/code/osv-reading.fate`, `advisory-matching.fate`), dangerous-import scanning (`dangerous-import.fate`), and deck-layer DAG/TCB enforcement (`deck/audit/code/layer-dag.fate`) |
| CWE-862 | Missing Authorization | `Out of Scope / App Responsibility` | Authorization models are application-defined. Fate aids enforcement through explicit capability tokens (`deck/base/code/capability/`, `@fate/base/effect`) and route declarations (`deck/compiler/code/check/routes.fate`) |
| CWE-798 | Use of Hard-coded Credentials | `Out of Scope / App Responsibility` | Secret management is handled externally via `zone` (`deck/base/code/zone-file.fate`) and environment bindings rather than source literals |

## OWASP Top 10 (2025) Coverage Matrix

| OWASP 2025 Category | Posture | Fate Controls and Remaining Application Duties |
| --- | --- | --- |
| A01:2025 Broken Access Control | `Runtime Enforced` + `Out of Scope / App Responsibility` | Capability-scoped directory (`deck/base/code/confined-directory.fate`, `capability/folder.fate`) and HTTP origin handles (`capability/http.fate`), typed effect rows (`deck/compiler/code/check/effects/layers.fate`), and sandbox attenuation (`deck/compiler/code/check/sandbox.fate`) eliminate ambient authority. CORS/CSRF helpers live in `@tool/web`, while domain RBAC/ABAC policy remains application responsibility |
| A02:2025 Security Misconfiguration | `Runtime Enforced` | Secure cookie defaults (`HttpOnly`, `SameSite`, `Secure` in `@tool/web`), strict sandbox defaults (`deck/compiler/code/check/sandbox.fate`), and static route validation (`deck/compiler/code/check/routes.fate`) reduce baseline drift |
| A03:2025 Software Supply Chain Failures | `Audited Searchable Escape` | SHA-256 and Ed25519 pin-verified lockfiles (`deck/audit/code/dependency/graph.fate`), OSV advisory auditing (`osv-reading.fate`, `advisory-matching.fate`), native binary constructor/export scanning and SHA-256 shim pinning (`dock-audit.fate`), and acyclic deck-layer/TCB hygiene (`layer-dag.fate`) |
| A04:2025 Cryptographic Failures | `Audited Searchable Escape` | Standard platform crypto wrappers (`deck/base/code/cryptography/{cipher,digest,ed25519,hmac,derive,random}.fate`) delegate to audited libraries (`rustls`, `RustCrypto`, `node:crypto`, Apple `CryptoKit`, JVM `javax.crypto`). Key rotation, TLS deployment, and secret lifecycle remain operational duties |
| A05:2025 Injection | `Compile-Time Proved` | Parameterized `query(...)` literals (`deck/grammar/code/text/query/`), auto-escaped `view` HTML (`deck/compiler/code/compile/view/lower.fate`), array-based process arguments, and static taint tracking (`deck/audit/code/taint-tracking.fate`) |
| A06:2025 Insecure Design | `Compile-Time Proved` + `Out of Scope / App Responsibility` | Dependent contracts (`deck/compiler/code/check/contracts.fate`), linear single-use resources (`deck/compiler/code/check/sole/spending.fate`), and explicit capability passing prevent common design flaws, while threat modeling of business workflows remains application responsibility |
| A07:2025 Authentication Failures | `Runtime Enforced` + `Out of Scope / App Responsibility` | Session cookie signing and CSRF protection live in `@tool/web` and `@tool/security`. MFA, rate limiting, and credential recovery policies remain application responsibility |
| A08:2025 Software or Data Integrity Failures | `Audited Searchable Escape` | Schema-strict `fill`/`melt` codecs (no arbitrary gadget deserialization), SHA-256 shim and header pinning (`deck/audit/code/dock-audit.fate`), sealed micro-kernel (`deck/proof/code/kernel/KERNEL.lock`), independent Rust Checker B (`deck/verify-rust/`), and exact-BigInt certificate replay (`deck/compiler/code/check/cert-tcb.fate`) |
| A09:2025 Security Logging and Alerting Failures | `Out of Scope / App Responsibility` | Structured SARIF audit output (`deck/audit/code/sarif-writing.fate`) and capability receipts (`fate audit --capabilities --unsafe`) cover build-time findings. Runtime SIEM ingestion, alert routing, and retention remain operational responsibility |
| A10:2025 Mishandling of Exceptional Conditions | `Compile-Time Proved` | Static exception tracking (`deck/compiler/code/check/effects.fate`, `returns.fate`), exhaustive `sift` handling on `result`/`maybe`, fail-closed capability outcomes (`confined-directory.fate`), and hardware FP control-register restoration on FFI unwind (`FateFloatStateGuard`) |

## Searchable Escape Hatches

Every security boundary in Fate that relaxes a compile-time guarantee uses an explicit, grep-friendly syntax marker audited by `deck/audit/` and `fate audit --capabilities --unsafe`:

1. `bind <alias>, name '<spec>'`: imports native host or C/Rust FFI modules. Audited by `deck/compiler/code/check/sandbox.fate`, `deck/audit/code/dangerous-import.fate`, and `deck/audit/code/dock-audit.fate`.
2. `mark unsafe`: marks explicit exception-catching or low-level blocks where callers handle host failures directly.
3. `mark base` and `mark roam`: explicitly mark postulated proof axioms and intentional infinite loops, surfaced in `fate prove`'s `trust` ledger and rejected under `--strict`.
4. `raw` HTML helpers: explicit bypass of automatic HTML escaping in `@tool/web`, tracked as a sink in `deck/audit/code/taint-tracking.fate`.
