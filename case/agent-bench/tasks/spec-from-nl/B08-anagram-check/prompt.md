# B08: Anagram Equivalence Check

Implement `are-anagrams` (TypeScript: `areAnagrams`, Rust: `are_anagrams`) taking two strings `first` and `second` and returning `true` if and only if they contain the exact same multiset of characters.

Requirements:
- Different lengths immediately return `false`.
- Two empty strings return `true`.
- Match exact character counts (e.g. `"aab"` and `"abb"` are not anagrams).
