# B15: JSON Nesting Depth

Implement `maximum-nesting-depth` (TypeScript: `maximumNestingDepth`, Rust: `maximum_nesting_depth`) taking a JSON text string and returning the maximum nesting depth of `{...}` objects and `[...]` arrays.

Requirements:
- Ignore `{`, `}`, `[`, and `]` characters that appear inside double-quoted strings `"..."`.
- Handle backslash escapes (`\"`, `\\`) inside double-quoted strings.
- A primitive JSON value (`42`, `"hello"`, `true`) has nesting depth `0`.
- `{}` and `[]` have nesting depth `1`.
