# Security Policy

## Reporting a Vulnerability

Report security vulnerabilities privately by emailing `base@clue.surf`.

Do not open public GitHub issues, pull requests, or discussion threads for undisclosed vulnerabilities.

Include in your report:

- Affected component and version (`fate --version` and target backend or platform)
- Minimal reproduction `.fate` source, command, or certificate file
- Expected security or verification boundary versus observed behavior
- Potential impact and any suggested mitigation

We acknowledge reports within 72 hours, confirm reproduction and severity, and coordinate a fix and public advisory once a patched release is available.

## Supported Releases

| Version | Security support |
| --- | --- |
| `0.4.x` (latest, currently `0.4.2`) | Supported |
| `< 0.4.0` | Unsupported |

## Security Boundaries in Scope

The following classes of defects are treated as security vulnerabilities:

- **Proof kernel and verifier soundness bypasses**: accepting an invalid proof in `deck/proof/code/kernel/`, `deck/verify-rust/` (`fate-verify-min`), `deck/compiler/code/check/cert-tcb.fate`, or `fate prove --lean` without a declared `mark base` axiom or `mark open` placeholder, or bypassing `KERNEL.lock` digest enforcement.
- **Compile-time sandbox and capability escapes**: bypassing `--sandbox <pure|script|plugin|local>`, `mark pure`, `need <capability>`, `fate audit --capabilities --unsafe`, or `fate list --diff --strict`.
- **OS confinement escapes**: breaking out of `fate run --sandbox` or MCP `fate_run` confinement under macOS Seatbelt (`/usr/bin/sandbox-exec`), Linux Bubblewrap (`bwrap`), or Wasmtime WASI, or causing a confinement check to silently fall back to unconfined execution.
- **Supply-chain and package integrity flaws**: bypassing SHA-256 or Ed25519 verification in `fate.surf/load`, `fate.surf/load.ps1`, `fate install`, `fate verify`, or `lock.fate` OCI resolution.
- **Standard library security wrapper flaws**: path traversal or symlink escapes in `@fate/base/confined-directory` and `@fate/base/capability/folder`, SSRF or redirect-validation bypasses in `@fate/base/capability/http`, or misuse of wrapped platform cryptographic primitives in `@fate/base/cryptography/*` (`rustls`, `RustCrypto`, `node:crypto`, Apple `CryptoKit`, JVM `javax.crypto`).
- **Editor and MCP server security bugs**: arbitrary command execution, path traversal outside the workspace, or unsanitized file writes in `@fate/language-server` or `fate serve mcp` (`fate_patch`, `fate_run`).

## Explicit Caveats and Out-of-Scope Items

- **Experimental direct backends**: `@fate/machine`, direct WebAssembly (`--emit wat`, `--emit wasm --target direct`), direct LLVM IR (`--emit llvm-ir`), `wgsl`, `glsl`, `hvm`, `swiftui`, and `compose` are marked `experimental` in `deck/compiler/code/compile/backend/registry.fate` and are not yet hardened against adversarial inputs.
- **Explicit author escape hatches**: bugs caused by unsafe foreign code inside author-written `bind` templates, `mark base` axioms, `mark roam` loops, `dynamic` FFI casts, or calling emitted Fate functions from untrusted host code that bypasses erased `lead` preconditions.
- **Windows EV Authenticode signing**: macOS releases are Apple Developer ID signed and notarized, while Windows binaries do not yet carry EV Authenticode signing. SmartScreen prompts on Windows are expected until EV signing is provisioned. Verify releases via the Ed25519 signature and SHA-256 digest in the signed OCI manifest.
- **Resource exhaustion on unbudgeted local compilation**: pathological local source files run without `--timeout` or solver work budgets (`FATE_PROOF_BUDGET`) are treated as ordinary compiler bugs rather than security advisories unless they break an enforced sandbox limit.

See [THREAT_MODEL.md](./THREAT_MODEL.md) for the full three-tier verification and TCB specification and [note/security-matrix.md](./note/security-matrix.md) for the CWE and OWASP mapping.
