# B07: Caesar Cipher Shift

Implement `caesar-shift` (TypeScript: `caesarShift`, Rust: `caesar_shift`) taking a text string and an integer offset `shift`, shifting ASCII lowercase letters `'a'`..`'z'` forward by `shift` modulo 26 while leaving all other characters unchanged.

Requirements:
- Support negative, zero, and >26 shifts (wrap cyclically across the 26 lowercase ASCII letters).
- Preserve spaces, digits, punctuation, and uppercase letters unchanged.
