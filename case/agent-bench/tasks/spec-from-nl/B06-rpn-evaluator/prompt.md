# B06: Reverse Polish Notation Evaluator

Define a tagged union `postfix-result` (TypeScript: `PostfixResult`, Rust: `PostfixResult`) with variants `ok` (carrying integer `value`) and `failed` (carrying text `reason`).

Implement `evaluate-postfix` (TypeScript: `evaluatePostfix`, Rust: `evaluate_postfix`) taking a list of string tokens representing integers (including optional leading `-`) and binary operators `+`, `-`, `*`, `/` (truncating integer division toward zero).

Requirements:
- Return `failed` on division by zero, stack underflow, malformed integer token, or if the final stack does not contain exactly one value.
- Return `ok` with the single resulting integer otherwise.
