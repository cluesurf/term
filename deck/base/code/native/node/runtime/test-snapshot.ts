// Node test snapshot runtime helper providing options for recursive directory
// creation. Reached only through `native/node/test/snapshot.term`.
const testSnapshot = {
  makeTreeOptions: (): { recursive: true } => ({ recursive: true }),
}
