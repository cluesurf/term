// THE REFERENCE WALKS of test/compile/node-rewrite-scope.ts, frozen: renameLocal, freeAliasTargets and applyAliases
// cut verbatim from the reflective mint bridge (compile/mint-bridge.ts before item term-self-host-001-0302 moved them
// into compile/node-rewrite.tree, decision 043), kept here so the suite holds the port to them from any clone (item
// term-self-host-001-2108). Never edited to follow the port: they are the oracle. The bridge is reduced to the two
// fields the walks read, and a program is any value they walk.

type Program = unknown

type Bridge = {
  // each alias a `find` gave, to the name it imports
  aliases: Map<string, string>
  // how many locals were renamed so far, for a fresh name
  shadows?: number
}

// Every free reference to the local `from` in a built body, read or written, renamed `to`. A construct that binds
// `from` again (a closure's parameter, a walk's item or index, a nested task, a case arm's `link` names, a handler's
// caught name) starts a new scope where `from` is that binding, so nothing under it is renamed
export function renameLocal<T>(value: T, from: string, to: string): T {
  const visit = (node: unknown): unknown => {
    if (Array.isArray(node)) {
      return node.map(visit)
    }

    if (node === null || typeof node !== 'object') {
      return node
    }

    const record = node as Record<string, unknown>

    if (record.form === 'variable' && record.name === from) {
      return { ...record, name: to }
    }

    const params = record.params as { name: string }[] | undefined
    const rebinds =
      (record.form === 'closure' || record.form === 'function') && params?.some(p => p.name === from)
        ? true
        : record.form === 'for-each' && (record.item === from || record.index === from)

    if (rebinds) {
      return node
    }

    const out: Record<string, unknown> = {}

    for (const [key, child] of Object.entries(record)) {
      if (key === 'span' || key === 'type' || key === 'binding') {
        out[key] = child
      } else if (key === 'cases' && Array.isArray(child)) {
        out[key] = child.map(arm =>
          (arm as { binds?: string[] }).binds?.includes(from) ? arm : visit(arm),
        )
      } else if (key === 'catch' && (child as { name?: string } | undefined)?.name === from) {
        out[key] = child
      } else {
        out[key] = visit(child)
      }
    }

    return out
  }

  return visit(value) as T
}

// A LOCAL NAMED LIKE AN ALIAS'S TARGET TAKES A FRESH NAME. `applyAliases` below renames every aliased reference to the
// imported name, so after it `find root, name project-root` then `save root, call project-root` reads `root` inside the
// scope of a local `root`: the TypeScript was `const root = root()`, and with the local saved first a later
// `call project-root` was checked against the local (term-compiler-0032). Here, before that rename, a `save`, a walk's
// item or index, or a closure's parameter named like a target is renamed `<name>__<n>` with its own uses wherever its
// scope reads an alias of that target, as a `save` that reads its own name is (statementOf, `save`). A task's parameter
// is not renamed: its name is a named argument callers write.
export function freeAliasTargets(bridge: Bridge, program: Program): void {
  const targets = new Set(bridge.aliases.values())

  if (targets.size === 0) {
    return
  }

  const readsAlias = (value: unknown, target: string): boolean => {
    if (value === null || typeof value !== 'object') {
      return false
    }

    if (Array.isArray(value)) {
      return value.some(one => readsAlias(one, target))
    }

    const node = value as Record<string, unknown>

    if (node.form === 'variable' && typeof node.name === 'string' && bridge.aliases.get(node.name) === target) {
      return true
    }

    return Object.entries(node).some(([key, child]) => key !== 'span' && key !== 'type' && readsAlias(child, target))
  }

  const fresh = (name: string): string => `${name}__${(bridge.shadows = (bridge.shadows ?? 0) + 1)}`

  const walk = (node: unknown): void => {
    if (Array.isArray(node)) {
      for (let at = 0; at < node.length; at++) {
        const one = node[at] as Record<string, unknown> | null

        if (one && typeof one === 'object' && one.form === 'let' && typeof one.name === 'string' && targets.has(one.name)) {
          const rest = node.slice(at + 1)

          if (readsAlias(one.init, one.name) || readsAlias(rest, one.name)) {
            const to = fresh(one.name)
            node.splice(at + 1, rest.length, ...renameLocal(rest, one.name, to))
            node[at] = { ...one, name: to }
          }
        }

        walk(node[at])
      }

      return
    }

    if (!node || typeof node !== 'object') {
      return
    }

    const record = node as Record<string, unknown>

    if (record.form === 'closure' && Array.isArray(record.params)) {
      for (const param of record.params as { name: string }[]) {
        if (targets.has(param.name) && readsAlias(record.body, param.name)) {
          const to = fresh(param.name)
          record.body = renameLocal(record.body, param.name, to)
          param.name = to
        }
      }
    }

    if (record.form === 'for-each') {
      for (const key of ['item', 'index'] as const) {
        const name = record[key]

        if (typeof name === 'string' && targets.has(name) && readsAlias(record.body, name)) {
          const to = fresh(name)
          record.body = renameLocal(record.body, name, to)
          record[key] = to
        }
      }
    }

    for (const key in record) {
      if (key !== 'span' && key !== 'type') {
        walk(record[key])
      }
    }
  }

  walk(program)
}

// A reference is a `variable` expression (a read or a call), a `record` construction, or a `named` type. A
// definition's own name is none of those, and an alias names something imported rather than defined here, so
// every match is a genuine reference.
export function applyAliases(
  aliases: Map<string, string>,
  program: Program,
): void {
  if (aliases.size === 0) {
    return
  }

  const walk = (node: unknown): void => {
    if (Array.isArray(node)) {
      node.forEach(walk)

      return
    }

    if (!node || typeof node !== 'object') {
      return
    }

    const record = node as Record<string, unknown>

    if (record.form === 'variable' && typeof record.name === 'string' && aliases.has(record.name)) {
      // kept, so binding sends it to the import even where the file defines the imported name itself
      record.alias = record.name
      record.name = aliases.get(record.name)!
    } else if (record.form === 'record' && typeof record.name === 'string' && aliases.has(record.name)) {
      // kept as a variable's is, so form binding sends `make chart-element` to the file its `find` named: it was
      // dropped, and both spellings bound to the form merged last (guides: language/modules, 2026-10-04)
      record.alias = record.name
      record.name = aliases.get(record.name)!
    } else if (record.form === 'call' && record.lean && Array.isArray(record.names)) {
      // a lean label that is an alias may be a nested call of the import: noted beside the label, left as written
      // `''` is no label, and no alias (compile/node.ts)
      const names = record.names as string[]

      if (names.some(name => name !== '' && aliases.has(name))) {
        record.leanAliases = names.map(name => (name === '' ? '' : (aliases.get(name) ?? '')))
      }
    } else if (
      record.kind === 'named' &&
      typeof record.name === 'string' &&
      aliases.has(record.name)
    ) {
      // `like chart-element`, kept for form binding the same way
      record.alias = record.name
      record.name = aliases.get(record.name)!
    }

    for (const key in record) {
      const value = record[key]

      if (value && typeof value === 'object') {
        walk(value)
      }
    }
  }

  walk(program)
}
