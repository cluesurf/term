// Which `use` lines of an emitted Rust program link, for term:native-entry's second pass (item 2144). The emitter
// writes a dock as `use <spec>;` with a spec no crate holds (`use node::fs;`, `use @term::make::code::resolve;`,
// `use hono::streaming;`), and those are commented out so rustc reaches name resolution. A bind's trait load is a
// `use` too (`to-nfc` loads `use unicode_normalization::UnicodeNormalization;`), rooted at a crate the manifest holds:
// commented out, every `.nfc()` read as an emitter defect (E0599) though the emit was right.

// a `use` written for a dock, by shape: a package path, a path with a colon, or a node module
const DOCK_USE = /^use (@[^;]+|[^ ;]*:[^:;][^;]*|node::[^;]+);/

// the roots that always link: the standard library and the crate's own paths
const STANDARD_ROOTS = new Set(['std', 'core', 'alloc', 'crate', 'self', 'super'])

// the root each manifest line names, as Rust spells it (`unicode-normalization = "0.1"` is `unicode_normalization`,
// `md5 = { package = "md-5", ... }` is `md5`)
export function crateRoots(manifestLines: string[]): Set<string> {
  const roots = new Set<string>()
  for (const line of manifestLines) {
    const at = line.indexOf('=')
    if (at <= 0) continue
    roots.add(line.slice(0, at).trim().replace(/-/g, '_'))
  }
  return roots
}

// the spec of a `use` no crate holds, or undefined for a line that is no such `use`
export function unlinkableUse(line: string, roots: Set<string>): string | undefined {
  const use = DOCK_USE.exec(line)
  if (!use) return undefined
  const spec = use[1]
  if (spec.startsWith('@') || spec.startsWith('node::')) return spec
  const root = spec.split('::')[0]
  if (STANDARD_ROOTS.has(root) || roots.has(root)) return undefined
  return spec
}

// the source with every unlinkable `use` commented out
export function commentUnlinkable(source: string, roots: Set<string>): string {
  return source
    .split('\n')
    .map(line => (unlinkableUse(line, roots) === undefined ? line : `// ${line}`))
    .join('\n')
}
