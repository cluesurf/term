# Fate Threat Model and Verification Architecture

This document defines the exact security and verification boundary of Fate: what the compiler verifies before run time, what is mechanized in Lean 4, what is enforced at run time, and what remains in the trusted computing base (TCB).

## Three-Tier Verification Architecture

| Tier | Enforcement point | Guarantees | Mechanisms |
| --- | --- | --- | --- |
| Tier 1 | Build time (`fate check`, `fate prove`, `fate prove --lean`) | Bounds, non-zero divisors, termination, contracts, theorems, typed effects, affine ownership, strict `unknown` narrowing | Dependent kernel, isolated exact-BigInt `cert-tcb.fate`, SHA-256-sealed 8-primitive micro-kernel (`KERNEL.lock`), independent Rust Checker B (`fate-verify-min`), Lean 4 export |
| Tier 2 | Run time (generated code and CLI sandboxes) | Uncatchable integer overflow traps, fallback bounds and division traps, FFI return validation, OS process confinement, path and SSRF guards | Emitted overflow guards (`__fateIntStop` / `checked_*` / `fateStop` / `FateStop`), Seatbelt (`sandbox-exec`), Bubblewrap (`bwrap`), Wasmtime WASI, `@fate/base` capability wrappers |
| Tier 3 | Trusted computing base (assumed, not mechanized) | Correct translation from `.fate` to target code, target compiler soundness, native crypto/TLS correctness, hardware execution | Parser, mill, elaborator, emitters, `tsc`, `rustc`, `swiftc`, `kotlinc`, audited platform crypto libraries, foreign `bind` boundaries, `mark base` axioms |

## Tier 1: Verified Before Run Time

### Automatic obligations and contracts

`fate prove` verifies four automatic Tier-0 obligation classes without extra annotations, plus explicit contracts and theorems:

1. **List bounds (`index`)**: every read or write stays inside `0 <= i < xs.length`.
2. **Non-zero integer divisors (`zero`)**: every integer `divide` and `modulo` divisor is proved non-zero.
3. **Termination (`ends`)**: `walk case` loops decrease a non-negative `fall` measure (or auto-derived variant), and recursive tasks terminate structurally or by explicit `fall` unless marked `mark roam` or opted out via `--no-strict-termination`.
4. **Fixed-width integer ranges (`width`)**: enabled by default (`FATE_WIDTH_RANGES=0` opts out), checking computed values against `u8`-`u32`, `i8`-`i32`, and runtime-backed `i64`/`u64` limits.
5. **Explicit contracts and theorems**: `lead` preconditions, `land` postconditions, `hold` loop invariants and assertions, `fall` measures, `hold halt` exceptional postconditions, and `rule`/`show` theorems.

### Isolated exact-BigInt certificate replayer (`cert-tcb.fate`)

Solver heuristics (Fourier-Motzkin, Chvatal-Gomory cuts, Omega integer splits, polynomial ring normalizer, Horner forms, congruence closure `grind`, Alethe proofs, SOS Gram matrices, univariate Sturm sequences, and multivariate CAD) are treated as untrusted search procedures. Their output certificates are independently replayed by `deck/compiler/code/check/cert-tcb.fate` (4,619 LOC).

- **Strict import firewall**: `cert-tcb.fate` imports only pure `@fate/base/*` primitives (`list`, `hash`, `maybe`, `ordering`, `text`, `integer/big`, `cryptography/digest`). It has zero imports from compiler IR, emitters, or search solvers.
- **Exact arbitrary-precision arithmetic**: every coefficient, multiplier, divisor, Bezout resultant, Sturm sign variation, isolating interval, and bound is verified using exact `big-integer` arithmetic with zero IEEE-754 floating-point rounding.
- **Integer vs rational domain discipline**: cutting planes and integer case splits are refused on rational-domain rows.

### Frozen 8-primitive micro-kernel and dual independent checkers

Pure kernel proofs and `.tproof-min` proof bundles are checked by two independent implementations:

- **Checker A (`deck/proof/code/kernel/`, 1,376 LOC)**: five pure `.fate` modules (`ast.fate`, `base.fate`, `check.fate`, `level.fate`, `reduce.fate`) implementing the 8-primitive dependent calculus with universe acyclicity (Bellman-Ford), QTT usage tracking (`0`/`1`/`many`), `Prop -> Type` large elimination refusal, and transitive axiom/open-claim/oracle manifests.
- **SHA-256 lockfile (`deck/proof/code/kernel/KERNEL.lock`)**: pins the exact SHA-256 digest of every kernel file, verified by static soundness hygiene checks and embedded in canonical `.tproof-min` headers. Any edit to the micro-kernel requires explicit security audit and resealing.
- **Checker B (`deck/verify-rust/`, crate `fate-verify-min`, 1,800 LOC)**: standalone zero-dependency Rust verifier (`src/lib.rs` 1,653 LOC, `src/main.rs` 147 LOC) compiling directly with `rustc --edition 2021` and implementing its own FIPS 180-4 SHA-256 and full `.tproof-min` DAG, level, WHNF, bidirectional typing, QTT, and manifest checks completely independent of Fate compiler codegen. Release builds compile with checked overflow enforcement (`overflow-checks = true` / `-C overflow-checks=yes`) alongside checked parser index arithmetic.

### Optional Lean 4 dual check (`fate prove --lean`)

`fate prove --lean` exports pure kernel claims and discharged `show` theorems to `.base/@fate/code/lean/hold.lean`, runs `#print axioms` on every exported declaration, and fails closed if Lean reports `sorryAx`, `Classical.choice`, `propext`, or any custom axiom. `Quot.sound` is allowed only when the exported Fate module explicitly uses `Quot` and is always reported in the axiom audit.

## Mechanized Metatheory (Exact Scope and Non-Claims)

Two standalone zero-Mathlib, zero-`sorry` Lean 4 formalizations verify core mathematical properties of Fate's proof layer:

1. **8-primitive micro-kernel metatheory (`test/formal/micro-kernel/`, 9,086 LOC)**: covers `Levels` (`bellman_ford_sound`), `Syntax` (closed 8-primitive de Bruijn AST, QTT quantities, parallel substitution), `Reduction` (Takahashi complete development, `church_rosser`, type-former injectivity), `Typing` (QTT semiring laws, `HasType`), `Preservation` (weakening, parallel substitution, `validity`, `preservation`), `Model` (universe-stratified binary PER model across all `ω` levels, `typing_sound`, `logical_consistency`, `no_closed_bit0_eq_bit1`), `Checker` (executable fuel-bounded `whnf`, `defeq`, `inferExpr`, `checkExpr`, `checkDecl`, constructive `checker_sound` and `checkDecl_sound`), and `AxiomAudit` (end-to-end rejection corollaries `checker_rejects_empty` and `checker_rejects_bit0_eq_bit1`, positive and negative computable non-vacuity witnesses, and `#print axioms` verification with zero `sorryAx`).
2. **Exact certificate replay soundness (`deck/compiler/rule/lean/CertificateReplay.lean`, 1,365 LOC)**: mirrors `cert-tcb.fate` over Lean `Int` with zero Mathlib, zero `sorry`, and zero custom axioms, proving soundness of Farkas refutations, Chvatal-Gomory cutting planes with integer/rational domain guards, Omega integer case splits, and self-contained replay artifacts.

### What the mechanized metatheory does NOT cover

- **Impredicative `Sort 0` across all `ω` levels simultaneously**: explicitly excluded in `MicroKernel.lean` (`MicroKernel.Typing` and `MicroKernel.Model`).
- **Completeness of the fuel-bounded executable checker**: `MicroKernel.Checker` proves soundness (`checker_sound`), not completeness.
- **Implementation refinement gap**: no machine-checked proof ties the Lean 4 formalization directly to the `.fate` source of `deck/proof/code/kernel/` or the Rust source of `deck/verify-rust/`.
- **Compiler pipeline and target toolchains**: the parser, mill, surface checker, dependent elaborator, IR passes, target emitters, Lean 4 kernel itself, and target compilers (`tsc`, `rustc`, `swiftc`, `kotlinc`) are outside the mechanized proof boundary.

## Tier 2: Checked at Run Time

- **Integer overflow**: `number` arithmetic never wraps silently. TypeScript halts outside `±(2^53 - 1)` via `__fateIntStop` / `__FateStop`, Rust panics on signed `i64` via `checked_*`, Swift writes stderr and exits via `fateStop` over 64-bit `Int`, and Kotlin throws uncatchable `FateStop` (`Math.*Exact`). Overflow stops bypass `halt take` handlers on every target.
- **Unproved bounds and division**: list reads retain runtime bounds checks unless discharged statically. Unproved integer division or remainder by zero raises catchable `FateException` (`defect`) on TypeScript and Kotlin, while Rust panics and Swift traps.
- **FFI and `unknown` boundaries**: `unknown` is unconditionally strict at compile time. Annotated bindings receiving `dynamic` FFI values emit runtime type validation raising `data-mismatch` on mismatch.
- **OS process confinement**: `fate run --sandbox` and MCP `fate_run` confine child processes through macOS Seatbelt (`/usr/bin/sandbox-exec`), Linux Bubblewrap (`bwrap --unshare-all --clearenv`), or Wasmtime WASI (`--sandbox=wasm`). If the host lacks a supported confinement provider, execution fails closed rather than running unconfined.
- **Capability confinement helpers**: `@fate/base/confined-directory` and `@fate/base/capability/folder` reject NUL bytes, backslashes, absolute paths, `..` traversal, and symlink escapes via `lstat` and real-path canonicalization. `@fate/base/capability/http` enforces origin allowlists, blocks private and reserved IP ranges, and re-validates every redirect hop.

## Tier 3: Trusted Computing Base and Explicit Assumptions

Every `fate prove` run prints a `trust` ledger listing every assumption active in the verified program:

- **Compiler and target toolchains**: `@fate/compiler` (parser, mill, surface checker, elaborator, IR optimizer, emitters) and host compilers (`tsc`/V8/Node, `rustc`/LLVM, `swiftc`, `kotlinc`/JVM, `wasmtime`).
- **Wrapped cryptographic and TLS libraries**: `@fate/base/cryptography/*` and `@tool/*` delegate cryptographic primitives and TLS to audited platform libraries (`rustls`, `RustCrypto` crates `sha2`/`hmac`/`hkdf`/`pbkdf2`/`aes-gcm`/`chacha20poly1305`/`ed25519-dalek`/`x25519-dalek`/`p256`/`p384`/`p521`/`k256`/`rsa`, `subtle`, `cookie`, `tower-http`, Node `node:crypto`, Web Crypto `SubtleCrypto`, Apple `CryptoKit`/`Foundation`, JVM `javax.crypto`/`java.security`).
- **Foreign `bind` boundaries**: native host code imported via `bind` or `runtime/*` shims is trusted not to corrupt Fate heap invariants, mutate aliased values handed as scalars, or violate erased `lead` preconditions.
- **Erased contracts at untrusted entry points**: `lead`, `land`, `hold`, and `fall` vanish before code emission. External JS, Rust, Swift, or Kotlin callers invoking emitted Fate functions directly bypass `lead` checks unless the boundary validates inputs explicitly.
- **Declared escape markers**: `mark base` axioms, `mark roam` intentional infinite loops, `mark unsafe` exception blocks, and Tier-0 obligations baselined in `hold.json`.

## Supply-Chain Security

- **Signed OCI releases**: `@fate/code` binaries publish to `ghcr.io/cluesurf/fate/code` with SHA-256 digests and Ed25519 signatures verified against the `@fate` key set.
- **Fail-closed installers**: `https://fate.surf/load` and `https://fate.surf/load.ps1` verify the release SHA-256 digest and Ed25519 signature before unpacking or executing the binary. `fate verify` re-checks an active installation against its signed release manifest.
- **Platform binary signing**: macOS binaries (`darwin-arm64`, `darwin-x64`) carry Apple Developer ID code signatures and notarization. Windows binaries (`windows-x64`, `windows-arm64`) do not yet carry EV Authenticode signatures. On Windows, rely on the Ed25519 and SHA-256 verification performed by the signed OCI release manifest before executing.
- **Dependency pinning and auditing**: `lock.fate` pins SHA-256 manifest digests and Ed25519 publisher keys for every installed package. `fate audit` checks OSV advisories, capability usage (`--capabilities --unsafe`), and dangerous imports, and `fate list --diff <ref> --strict` fails CI if a change grants any task new native module reach.

See [SECURITY.md](./SECURITY.md) for vulnerability reporting and [note/security-matrix.md](./note/security-matrix.md) for the CWE and OWASP Top 10 mapping.
