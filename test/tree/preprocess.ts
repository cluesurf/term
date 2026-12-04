// The `test` preprocessor lives in the compiler tree as Term (reusable by the `term test` CLI): its port,
// deck/call/code/work/preprocess/test-rewriting.tree (item 1164). This re-exports it so the dev harness
// (test/tree/run.ts) keeps working. See note/library/seed/test-dsl.md.
export { preprocessTests } from '@term/call/code/work/preprocess/test-rewriting'
export type { Preprocessed } from '@term/call/code/work/preprocess/test-rewriting'
