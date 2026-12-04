// check/elaborate.ts `kindsApart` (:184-279) as it stood before item term-self-host-001-0070 collapsed the face,
// copied verbatim and exported, the reference of the kinds-apart rule's pair (item 0353, decision 055 section 1).
// The kernel's constant names come from the Term part elaborate.ts read them from, check/elaborating-data.tree.
// Kept here, frozen, as the oracle of test/compile/node-rewrite-kinds-apart.ts in any clone (item
// term-self-host-001-2108). Never edited to follow the port.

import * as elaborating from '@term/make/code/check/elaborating-data'
import type { Program } from '@term/make/code/compile/node'
import type { Term } from '@term/make/code/check/judge'

// the base signature's constant names, which a task of the program must not take (`kindsApart`)
const BASE_SIGNATURE = elaborating.baseSignature() as { name: string; type: Term }[]

// ONE NAME, TWO KINDS (module-scope-0005). A task and a form may share a name, told apart by where it stands, but the
// kernel keeps one namespace of constants: the form's type former and the task's definition were both `point`, and a
// type position found the task (`kernel: expected a type`). So, on the kernel's OWN copy of the program, a form whose
// name a task also has is renamed `<name>__form` everywhere it stands as a type: a named type, a construction, a raise,
// a method's owner. Tasks keep their names. The emitted program never sees this copy.
//
// A PARAMETER is the same collision one scope down (self-hosting, 2026-10-04): a task is a Π type, so its result type
// sits under its parameters' binders, and `take box, like box` / `like box` found the PARAMETER `box` where the result
// type named the form, `kernel: type mismatch: expected box, found box`. The ir/net port met it as `take net, like net`.
// So a form whose name any parameter has is renamed the same way. test/check/form-parameter.ts holds it.
//
// And a TASK named like one of the kernel's own constants (BASE_SIGNATURE: `equal`, `notequal`, `cond`, ...) is renamed
// `<name>__task` on the kernel's copy, at its definition and every call of it. The kernel lowers `is-equal` to its
// `equal`, so a user task `equal` took the comparison over: every `is-equal` in the module failed as
// `expected <form>, found Type 0`, pointing at a task that had nothing wrong with it (the check/cubical port,
// 2026-10-04). test/check/builtin-name.ts holds it
export function kindsApart(program: Program): Program {
  const tasks = new Set(program.flatMap(s => (s.form === 'function' && !s.method ? [s.name] : [])))
  const params = new Set(program.flatMap(s => (s.form === 'function' ? s.params.map(p => p.name) : [])))
  // and a top-level `host` VALUE is the same collision once more: grammar/v4's participle table is `host non-finite`, a
  // list of the form `non-finite`, and `size(non-finite)` in a hold found the form, `kernel: type mismatch: expected
  // (Array ?), found Type 0` (mesh deck-build, 2026-10-13)
  const constants = new Set(program.flatMap(s => (s.form === 'let' && typeof s.name === 'string' ? [s.name] : [])))
  // and a form named `type` is the same collision with the kernel's UNIVERSE, which `like type` names when no form
  // does: the compiler's own AST declares one (compile/node.tree), and every task answering it failed as `kernel: type
  // mismatch` (2026-10-05, test/check/form-named-type.ts)
  const shared = new Set(
    program.flatMap(s =>
      s.form === 'record-type' && (tasks.has(s.name) || params.has(s.name) || constants.has(s.name) || s.name === 'type') ? [s.name] : [],
    ),
  )
  const kernelNames = new Set(BASE_SIGNATURE.map(entry => entry.name))
  const clashing = new Set([...tasks].filter(name => kernelNames.has(name)))

  if (shared.size === 0 && clashing.size === 0) {
    return program
  }

  const copy = structuredClone(program)
  const apart = (name: string): string => (shared.has(name) ? `${name}__form` : name)
  const task = (name: string): string => (clashing.has(name) ? `${name}__task` : name)

  const visit = (node: unknown): void => {
    if (!node || typeof node !== 'object') {
      return
    }

    if (Array.isArray(node)) {
      node.forEach(visit)

      return
    }

    const record = node as Record<string, unknown>

    if (record.kind === 'named' && typeof record.name === 'string') {
      record.name = apart(record.name)
    }

    if ((record.form === 'record' || record.form === 'record-type') && typeof record.name === 'string') {
      record.name = apart(record.name)
    }

    if (record.form === 'throw' && typeof record.raise === 'string') {
      record.raise = apart(record.raise)
    }

    if (record.form === 'function' && record.method && typeof (record.method as { form?: unknown }).form === 'string') {
      const method = record.method as { form: string }
      method.form = apart(method.form)
    }

    // a top-level task named like a kernel constant, and every call of it
    if (record.form === 'function' && !record.method && typeof record.name === 'string') {
      record.name = task(record.name)
    }

    if (record.form === 'call') {
      const callee = record.callee as { form?: string; name?: unknown } | undefined

      if (callee?.form === 'variable' && typeof callee.name === 'string') {
        callee.name = task(callee.name)
      }
    }

    for (const [key, value] of Object.entries(record)) {
      if (key !== 'span') {
        visit(value)
      }
    }
  }

  visit(copy)

  return copy
}
