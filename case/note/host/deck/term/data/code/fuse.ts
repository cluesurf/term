import { exceptionCode, exceptionTime } from "../../base/code/exception"
import { concat as concatIn01 } from "../../base/code/text/string"
import { quote } from "./node"
import { listGet, listJoin, listLength, listPop, listPush, listSet } from "../../base/code/list"
import type { Data, DataEntry, DataFile, DataTree } from "./base"
import type { Maybe } from "../../base/code/maybe"

import { TermException, __termRaised } from "../../runtime"

const __termVariantNone = Object.freeze({ form: "none" as const })

export function expand(file: DataFile): Data {
  const expanding: string[] = ([] as string[])
  return expandValue(file.root, file.trees, expanding)
}

export function expandWith(value: Data, trees: DataTree[]): Data {
  const expanding: string[] = ([] as string[])
  return expandValue(value, trees, expanding)
}

function findTree(trees: DataTree[], name: string): Maybe<DataTree> {
  for (const anchor of trees) {
    if (anchor.name === name) {
      return { form: "some", value: anchor }
    }
  }
  return __termVariantNone
}

function expandValue(value: Data, trees: DataTree[], expanding: string[]): Data {
  if (value.form === "hash") {
    const list = value.list
    return { form: "hash", list: expandEntries(list, trees, expanding) }
  } else if (value.form === "array") {
    const list = value.list
    return { form: "array", list: expandItems(list, trees, expanding) }
  } else if (value.form === "graft") {
    const name = value.name
    throw __termRaised(
      new TermException(
        {
          host: "@term/data",
          form: "data-defect",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Not data",
          link: {
            rule: concatIn01(quote(name), " is fused where a value belongs"),
            line: 0,
            thing: "data",
          },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "@term/data/code/base.tree#data-defect",
      ),
      "expand-value @term/data/code/fuse.tree:110",
    )
  } else if (value.form === "text") {
    return value
  } else if (value.form === "number") {
    return value
  } else if (value.form === "decimal") {
    return value
  } else if (value.form === "flag") {
    return value
  } else {
    return value
  }
}

function replaceIn02(out: DataEntry[], entry: DataEntry): void {
  let index: number = 0
  while (index < out.length) {
    const present: DataEntry = listGet(out, index)
    if (present.name === entry.name) {
      listSet(out, index, entry)
      return
    }
    index = index + 1
  }
  out.push(entry)
}

function guardCycle(expanding: string[], name: string): void {
  for (const open of expanding) {
    if (open === name) {
      const chain: string[] = ([] as string[])
      for (const passed of expanding) {
        chain.push(passed)
      }
      chain.push(name)
      throw __termRaised(
        new TermException(
          {
            host: "@term/data",
            form: "data-defect",
            code: exceptionCode(),
            time: exceptionTime(),
            note: "Not data",
            link: {
              rule: concatIn01(
                quote(name),
                concatIn01(" fuses itself through ", listJoin(chain, ", ")),
              ),
              line: 0,
              thing: "data",
            },
            base: undefined as any,
            site: undefined as any,
            flow: [],
          },
          "@term/data/code/base.tree#data-defect",
        ),
        "guard-cycle @term/data/code/fuse.tree:200",
      )
    }
  }
}

function expandEntries(list: DataEntry[], trees: DataTree[], expanding: string[]): DataEntry[] {
  const out: DataEntry[] = ([] as DataEntry[])
  for (const entry of list) {
    if (entry.base.form === "graft") {
      const name = entry.base.name
      const found: Maybe<DataTree> = findTree(trees, name)
      if (found.form === "none") {
        throw __termRaised(
          new TermException(
            {
              host: "@term/data",
              form: "data-defect",
              code: exceptionCode(),
              time: exceptionTime(),
              note: "Not data",
              link: {
                rule: concatIn01(quote(name), " is fused but no tree declares it"),
                line: 0,
                thing: "data",
              },
              base: undefined as any,
              site: undefined as any,
              flow: [],
            },
            "@term/data/code/base.tree#data-defect",
          ),
          "expand-entries @term/data/code/fuse.tree:239",
        )
      } else {
        const value = found.value
        if (value.hold === "list") {
          throw __termRaised(
            new TermException(
              {
                host: "@term/data",
                form: "data-defect",
                code: exceptionCode(),
                time: exceptionTime(),
                note: "Not data",
                link: {
                  rule: concatIn01(quote(name), " holds list items and is fused into a map"),
                  line: 0,
                  thing: "data",
                },
                base: undefined as any,
                site: undefined as any,
                flow: [],
              },
              "@term/data/code/base.tree#data-defect",
            ),
            "expand-entries @term/data/code/fuse.tree:253",
          )
        }
        guardCycle(expanding, name)
        expanding.push(name)
        const fused: DataEntry[] = expandEntries(value.entries, trees, expanding)
        popLast(expanding)
        for (const one of fused) {
          replaceIn02(out, one)
        }
      }
    } else if (entry.base.form === "hash") {
      replaceIn02(out, { name: entry.name, base: expandValue(entry.base, trees, expanding) })
    } else if (entry.base.form === "array") {
      replaceIn02(out, { name: entry.name, base: expandValue(entry.base, trees, expanding) })
    } else if (entry.base.form === "text") {
      replaceIn02(out, entry)
    } else if (entry.base.form === "number") {
      replaceIn02(out, entry)
    } else if (entry.base.form === "decimal") {
      replaceIn02(out, entry)
    } else if (entry.base.form === "flag") {
      replaceIn02(out, entry)
    } else {
      replaceIn02(out, entry)
    }
  }
  return out
}

function expandItems(list: Data[], trees: DataTree[], expanding: string[]): Data[] {
  const out: Data[] = ([] as Data[])
  for (const item of list) {
    if (item.form === "graft") {
      const name = item.name
      const found: Maybe<DataTree> = findTree(trees, name)
      if (found.form === "none") {
        throw __termRaised(
          new TermException(
            {
              host: "@term/data",
              form: "data-defect",
              code: exceptionCode(),
              time: exceptionTime(),
              note: "Not data",
              link: {
                rule: concatIn01(quote(name), " is fused but no tree declares it"),
                line: 0,
                thing: "data",
              },
              base: undefined as any,
              site: undefined as any,
              flow: [],
            },
            "@term/data/code/base.tree#data-defect",
          ),
          "expand-items @term/data/code/fuse.tree:353",
        )
      } else {
        const value = found.value
        if (value.hold === "hash") {
          throw __termRaised(
            new TermException(
              {
                host: "@term/data",
                form: "data-defect",
                code: exceptionCode(),
                time: exceptionTime(),
                note: "Not data",
                link: {
                  rule: concatIn01(quote(name), " holds map entries and is fused into a list"),
                  line: 0,
                  thing: "data",
                },
                base: undefined as any,
                site: undefined as any,
                flow: [],
              },
              "@term/data/code/base.tree#data-defect",
            ),
            "expand-items @term/data/code/fuse.tree:367",
          )
        }
        guardCycle(expanding, name)
        expanding.push(name)
        const fused: Data[] = expandItems(value.items, trees, expanding)
        popLast(expanding)
        for (const one of fused) {
          out.push(one)
        }
      }
    } else if (item.form === "hash") {
      out.push(expandValue(item, trees, expanding))
    } else if (item.form === "array") {
      out.push(expandValue(item, trees, expanding))
    } else if (item.form === "text") {
      out.push(item)
    } else if (item.form === "number") {
      out.push(item)
    } else if (item.form === "decimal") {
      out.push(item)
    } else if (item.form === "flag") {
      out.push(item)
    } else {
      out.push(item)
    }
  }
  return out
}

function popLast(list: string[]): void {
  if (list.length > 0) {
    listPop(list)
  }
}
