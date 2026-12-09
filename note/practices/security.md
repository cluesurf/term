# Security Engineering Practices and Differential Oracle Spec

Security-critical functionality in Term (`@term/application/http/*`, `@term/base/cryptography/*`, cookies, CORS, CSRF, sessions, auth, escaping, database parameterization, and sandboxes) must **never ship hand-rolled implementations** while battle-tested platform libraries exist.

## Core Policy: Wrap First, Cook Slowly, Prove by Differential Oracle

1. **Wrap respected platform libraries first.** On every backend, delegate security-critical parsing, policy evaluation, cryptographic primitives, and token handling to audited, widely deployed standard libraries (`cookie` crate, `tower-http::cors`, `ring` / `aws-lc-rs`, `subtle`, `hmac`, `base64` on Rust; `node:crypto`, Web Crypto `SubtleCrypto`, Web `Headers`, `cookie` / `hono` on Node/Cloudflare; `CryptoKit` / `Foundation` on Swift; `javax.crypto` / `java.security` on Kotlin) behind thin, typed `.tree` interfaces.
2. **Never rush pure-Term security rewrites into production.** Any pure-Term implementation of a security protocol stays experimental and cooks slowly until it passes exhaustive differential testing across every aspect and edge-case permutation against the reference Rust and TypeScript standard libraries over an extended hardening period.
3. **Compare every aspect and permutation against standard oracles.** Differential test suites must compare Term's output (status codes, serialized header lines, parsed maps, allow/deny decisions, MAC bytes, and error rejections) against standard Rust and TypeScript libraries on valid inputs, boundary values, encoding corner cases, and hostile smuggling inputs.
4. **Fail closed on ambiguity.** Reject malformed names, control characters, truncated tokens, unknown versions, expired timestamps, and unsafe policy combinations (such as `Access-Control-Allow-Credentials: true` with `Access-Control-Allow-Origin: *`) rather than coercing or guessing.
5. **Preserve cross-backend parity.** Every security check must return identical allow/deny decisions and identical wire bytes across Node, Cloudflare Workers, Rust, Swift, and Kotlin.

## Reference Oracles by Surface

| Security Surface | Term Module | Reference Oracles (Rust / TypeScript) | Mandatory Permutation Matrix |
| --- | --- | --- | --- |
| **Cookies (RFC 6265)** | `deck/application/code/http/cookie.tree` | Rust `cookie` crate (`cookie::Cookie`), npm `cookie` (`parse` / `serialize`) | Empty header, multiple pairs, duplicate names (first-wins vs precedence), `=` inside values, surrounding quotes, whitespace around `;` and `=`, percent-encoded UTF-8 vs invalid `%` escapes, CR/LF/NUL/CTL/`\x7f`/`;` injection in name/value/path/domain, `HttpOnly`, `Secure`, `SameSite` (`Strict`, `Lax`, `None` requiring `Secure`), `Max-Age` (`0`, negative, positive, omitted), `Path`, `Domain`, multiple `Set-Cookie` headers on normal responses and redirects |
| **CORS (Fetch Standard)** | `deck/application/code/http/cors.tree` | Rust `tower-http::cors::CorsLayer`, npm `cors` | Missing `Origin`, literal `Origin: *`, exact origin match, case sensitivity, trailing slash mismatch, wildcard `*` with `credentials: false`, wildcard `*` with `credentials: true` (must fail closed, never emit `*` + credentials), `OPTIONS` preflight with/without `Access-Control-Request-Method`, `Access-Control-Request-Headers`, `Max-Age`, `Expose-Headers`, `Vary: Origin` preservation and merging when `Vary` already exists |
| **CSRF Protection** | `deck/application/code/http/csrf.tree` | OWASP Signed Double-Submit Cookie spec, Rust `hmac`/`subtle`, Node `node:crypto` (`createHmac`, `timingSafeEqual`) | Safe methods (`GET`, `HEAD`, `OPTIONS`) vs unsafe methods (`POST`, `PUT`, `PATCH`, `DELETE`, custom verbs), missing cookie, missing header/body token, mismatched cookie vs header, valid token signed with wrong secret, tampered nonce or signature byte, truncated or extra segments, length-mismatch constant-time comparison, URL-encoded `_csrf` form body parsing, lowercase/mixed-case header lookup |
| **Signed Sessions** | `deck/application/code/http/session.tree` | Rust `cookie::SignedJar` / `hmac` + `base64`, Node `node:crypto` + `Buffer.from(..., 'base64url')`, `@oslojs/crypto` | Empty payload, 1/2/3-byte base64url padding remainders (`a`, `ab`, `abc`), UTF-8 and `+`/`/`/`=` special characters, exact boundary expiry (`now == exp`, `now == exp - 1`, `now == exp + 1`), negative/zero TTL, key rotation (`primary` valid, `previous` valid, unknown key rejected), tampered version/expiry/payload/signature, malformed dot-segment count |
| **Security Headers & Middleware** | `deck/application/code/http/middleware.tree` | Rust `tower-http`, npm `helmet` | Onion execution order (`outer-before -> inner-before -> handler -> inner-after -> outer-after`), short-circuiting (CORS preflight `204`, CSRF `403`) skipping inner handler, header preservation across multi-value `extra-headers`, default `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin` |
| **HTML & Script JSON Escaping** | `deck/application/code/dom/native/node/html.tree`, `deck/application/code/http/escape.tree` | Rust `askama_escape` / `serde_json`, npm `devalue` / `serialize-javascript` | `</script>`, `<!--`, `-->`, `<`, `>`, `&`, `"`, `'`, `\u2028`, `\u2029`, nested quotes, valid `JSON.parse` round-trip of escaped script payloads |
| **SQL Parameterization** | `deck/base/code/database/{sqlite,postgres}.tree`, `deck/application/code/base/` | Rust `rusqlite` / `tokio-postgres`, Node `node:sqlite` / `pg` | Bound parameters containing `'`, `"`, `;`, `--`, `/* */`, NUL bytes, SQL `NULL` vs `""` vs `0` vs `false` typed `maybe<T>` decoding, transaction `ROLLBACK` on exception and connection release |
| **Cryptography** | `deck/base/code/cryptography/*` | NIST / RFC test vectors (RFC 4231 HMAC-SHA256, RFC 8032 Ed25519, RFC 5869 HKDF, NIST SP 800-38D AES-GCM), Node `node:crypto`, Rust `ring` | Official RFC test vectors byte-for-byte, empty messages, block-boundary lengths, wrong-key and tampered-tag rejection, constant-time equality across equal and unequal lengths |

## Differential Testing Workflow

Every new or modified security module must ship with a differential test file (`test/site/http-security-differential.tree` or `test/base/crypto-differential.tree`) that:

1. **Generates a deterministic matrix of permutations** covering valid inputs, boundary values, Unicode/encoding edge cases, and hostile smuggling inputs.
2. **Runs Term's implementation and the reference oracle on the exact same inputs** (invoking `node:crypto`, Web `Headers`, Rust `cookie` / `hmac` / `tower-http`, or npm `cookie` / `cors` directly).
3. **Asserts exact agreement** on status codes, serialized header lines, parsed key/value maps, allow/deny booleans, and cryptographic MAC bytes. Any intentional deviation from a reference library (such as Term being stricter on `SameSite=None` without `Secure` or literal `Origin: *` under credentials) must be explicitly documented both in this file and in the test assertion.
4. **Runs in CI and before every release** alongside `term test` and `term audit --code`.

## Wrapped Standard Library vs Pure-Term Status

Term wraps battle-tested platform libraries first for every cryptographic primitive and tracks native wrappers for HTTP protocol layers while cooking pure-Term versions (`mark draft`) against exhaustive differential oracles:

| Module | Mark | Currently Wrapped Platform Libraries | Pure-Term Layer (Differentially Verified) | Recommended Native Wrapper Targets |
| --- | --- | --- | --- | --- |
| `deck/application/code/http/cookie.tree` | `mark draft` | None directly (UTF-8 / percent codec via `@term/base/url/percent`) | RFC 6265 / 6265bis `parse-cookies`, `format-cookie`, `with-cookie`, `clear-cookie` | Node/Cloudflare: `hono/utils/cookie` (already installed in `package.json`, `hono@^4.13.16`); Rust: `cookie` crate (`0.18`) |
| `deck/application/code/http/cors.tree` | `mark draft` | None directly | Fetch Standard `apply-cors`, `handle-cors-preflight`, `Vary` merging | Node/Cloudflare: `hono/cors` (already installed); Rust: `tower-http` (`features = ["cors"]`) |
| `deck/application/code/http/csrf.tree` | `mark draft` | `@term/base/cryptography/hmac` (`node:crypto` `createHmac` + `timingSafeEqual`, Web Crypto `SubtleCrypto`, Rust `hmac` + `sha2`) and `@term/base/cryptography/random` (`node:crypto` `randomBytes`, Web Crypto `getRandomValues`, Rust `getrandom`) | Signed double-submit `{nonce}.{sig}` verification and `application/x-www-form-urlencoded` `_csrf` extraction | Node/Cloudflare: `URLSearchParams` for form body parsing; Rust: add `subtle = "2"` crate to `deck/base/code/native/rust/Cargo.toml` for hardware-resistant constant-time compare |
| `deck/application/code/http/session.tree` | `mark draft` | `@term/base/cryptography/hmac` (`node:crypto`, Web Crypto, Rust `hmac` + `sha2`) and `@term/base/bytes` (`Buffer` base64/hex on Node, Rust `base64`/`hex`) | `v1.{exp}.{b64url}.{sig}` envelope, base64url framing, expiry checks, key rotation | Node/Cloudflare: native `Buffer.from(..., 'base64url')` binding; Rust: `base64::engine::general_purpose::URL_SAFE_NO_PAD` + `cookie::SignedJar` / `subtle` |
| `deck/application/code/http/middleware.tree` | `mark draft` | Delegates to `cors.tree` and `csrf.tree` | Onion composer and non-clobbering default security headers | Node/Cloudflare: `hono/secure-headers` (`overwrite: false`, already installed); Rust: `tower-http::set_header` (`if_not_present`) |

## Intentional Stricter Guarantees in Term

When Term deliberately rejects an input that a permissive reference library accepts, document the exact rule here so differential tests check the stricter contract explicitly:

- **`cookie.tree` (`format-cookie` & `parse-cookies`)**:
  - Rejects CR (`\r`), LF (`\n`), NUL, ASCII control characters (`< 0x20`), DEL (`0x7f`), non-ASCII (`> 0x7e`), and `;` in cookie names, values, `Path`, and `Domain` (plus spaces in `Domain`) to prevent header splitting, attribute injection, and Web `Headers` ByteString crashes.
  - Enforces RFC 6265bis `SameSite` validation: accepts only `Strict`, `Lax`, `None` (case-insensitively normalized), or empty `""`, and rejects `SameSite=None` whenever `secure: false`.
  - Enforces RFC 6265bis cookie prefix invariants (matching `hono/utils/cookie`): `__Secure-*` requires `secure: true`, and `__Host-*` requires `secure: true`, `path: "/"`, and empty `domain`.
  - Ignores incoming `Cookie` header pairs whose name contains whitespace, control characters, non-ASCII, `"`, `;`, or `=` (matching `hono/utils/cookie` `relaxedCookieNameRegEx`).
- **`cors.tree` (`resolve-allowed-origin`, `apply-cors`, `handle-cors-preflight`)**:
  - Rejects literal `Origin: *`, empty `Origin`, and any `Origin` or reflected `Access-Control-Request-Headers` containing control characters or non-ASCII (`< 0x20` or `> 0x7e`).
  - Refuses to combine `Access-Control-Allow-Credentials: true` with wildcard `Access-Control-Allow-Origin: *`, failing closed with no allow headers even when `"*"` is present in `origins`.
  - Never emits `Access-Control-Allow-Credentials: true` on disallowed origins (stricter than `hono/cors`, which attaches `ACAC` regardless of origin allow outcome).
  - Always attaches deduplicated `Vary: Origin` whenever the policy is non-empty and not a static public wildcard `["*"]` (`credentials: false`), including on absent/disallowed origins and mixed `["https://a.test", "*"]` preflights, and attaches `Vary: Access-Control-Request-Headers` whenever `Access-Control-Request-Headers` is reflected.
- **`csrf.tree` (`require-csrf`, `read-body-csrf-token`, `verify-csrf-token`)**:
  - Enforces constant-time signature verification (`is-equal-secret` / `timingSafeEqual`) over canonical lowercase 64-char hex HMAC-SHA256 digests.
  - Requires exact media type `application/x-www-form-urlencoded` (parsed before `;`, trimmed and lowercased) before reading `_csrf` from a request body, rejecting prefix-smuggled types such as `application/x-www-form-urlencoded-evil`.
  - Fails closed when `x-csrf-token` header is present but empty rather than silently falling back to the form body.
- **`session.tree` (`sign-session`, `verify-session`, `set-session-cookie`)**:
  - Enforces constant-time HMAC-SHA256 verification and rejects unknown versions, wrong segment counts, non-numeric expiries, expired timestamps (`now >= exp`), non-positive TTLs, invalid base64url lengths (`length % 4 == 1`), and `max-age == 0` in `set-session-cookie` (use `clear-cookie` to expire).
- **`middleware.tree` (`apply-security-headers`)**:
  - Applies `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and `Referrer-Policy: strict-origin-when-cross-origin` only when not already set by a downstream handler (matching `hono/secure-headers` with `overwrite: false` and `tower-http` `if_not_present`), preserving custom headers and multi-value `extra-headers` (`Set-Cookie`).

## Verified Differential Oracle Results

Verified via `test/site/http-security-differential.tree` (17 tests, 100% pass) alongside `test/site/http-production-primitives.tree` (18 tests, 100% pass):

- **Cookies**: 20 header parsing cases matched verbatim against `hono/utils/cookie.parse` + malformed `%ZZ`/`%2`/`%`/`%FF%FE` crash checks + 432-cell `format-cookie` Cartesian matrix (396 valid matched verbatim against `hono/utils/cookie.serialize` and accepted by Web `Headers`, 36 `SameSite=None` without `Secure` rejected) + `__Secure-`/`__Host-` prefix invariants + 25 invalid RFC 2616/CTL/non-ASCII names + 35 value/path/domain/SameSite injection payloads + multi-`Set-Cookie` round-trip via `Headers.getSetCookie()`.
- **CORS**: 360-cell Cartesian matrix (`5 origins × 2 credentials × 9 Origin headers × 4 methods/preflights`) verifying all Fetch safety invariants + 120 live `hono/cors` oracle comparisons + 5 `Vary` deduplication cases + CR/LF header-injection guards.
- **CSRF**: All 6 RFC 4231 HMAC-SHA256 test vectors (Cases 1, 2, 3, 4, 6, 7) + `node:crypto.timingSafeEqual` parity + live `node:crypto` byte-for-byte signature verification across ASCII/UTF-8/block-crossing secrets + 15 HTTP verb checks + 15 tamper/byte-flip attacks + `URLSearchParams` form-body and strict `Content-Type` parity.
- **Sessions**: 16 payloads (all length mod 3 remainders, empty, UTF-8/emoji/CJK, base64 `+`/`/`/`=` edge bytes) verified character-for-character against `Buffer.from(..., 'base64url')` + `node:crypto.createHmac('sha256', ...)` + exact expiry boundaries (`exp - 1`, `exp`, `exp + 1`) + 15 hostile/tampered token rejections + 5 key-rotation permutations.
- **Middleware**: 3-layer onion entry/exit trace proof + zero-invocation short-circuit proofs for CORS `204`/`403` and CSRF `403` + live `hono/secure-headers({ overwrite: false })` parity + multi-`Set-Cookie` preservation through `Web Headers.getSetCookie()`.
