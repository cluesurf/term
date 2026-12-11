# B01: Roman Numeral Value

Implement a function `roman-to-number` (TypeScript: `romanToNumber`, Rust: `roman_to_number`) that converts a valid uppercase Roman numeral string using symbols `I`, `V`, `X`, `L`, `C`, `D`, and `M` into its integer value.

Requirements:
- Support standard subtractive pairs (`IV` = 4, `IX` = 9, `XL` = 40, `XC` = 90, `CD` = 400, `CM` = 900).
- An empty string returns `0`.
- Any unrecognized symbol contributes `0`.
