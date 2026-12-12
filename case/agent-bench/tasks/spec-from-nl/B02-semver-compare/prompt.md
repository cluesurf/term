# B02: Semantic Version Comparison

Define a record `semantic-version` (TypeScript: `SemanticVersion`, Rust: `SemanticVersion`) with integer fields `major`, `minor`, and `patch`.

Implement `compare-version` (TypeScript: `compareVersion`, Rust: `compare_version`) taking two semantic versions `first` and `second` and returning:
- `-1` if `first` is older than `second`,
- `0` if they are equal,
- `1` if `first` is newer than `second`.
