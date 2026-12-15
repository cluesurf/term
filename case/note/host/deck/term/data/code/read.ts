import { expand } from "./fuse"
import { scan } from "./scan"
import { exceptionCode, exceptionTime } from "../../base/code/exception"
import { concat as concatIn01 } from "../../base/code/text/string"
import { integerText, quote } from "./node"
import { listGet, listLength, listPush } from "../../base/code/list"
import { isKey } from "./write"
import type { Data, DataEntry, DataFile, DataTree } from "./base"
import type { ScanNode } from "./node"

import { TermException, __termRaised, __termIntStop, __termEqual } from "../../runtime"

const __termVariantBlank = Object.freeze({ form: "blank" as const })

export function read(input: string): Data {
  return expand(readRaw(input))
}

export function readRaw(input: string): DataFile {
  const roots: ScanNode[] = scan(input)
  const trees: DataTree[] = ([] as DataTree[])
  const entries: DataEntry[] = ([] as DataEntry[])
  const items: Data[] = ([] as Data[])
  let seenData: boolean = false
  for (const root of roots) {
    const kind: string = headKind(root)
    if (kind === "tree") {
      if (seenData) {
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
                  quote(keyOf(root)),
                  " is declared after data. Anchors come first",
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
          "read-raw @term/data/code/read.tree:77",
        )
      }
      const anchor: DataTree = readTree(root)
      for (const known of trees) {
        if (__termEqual(known.name, anchor.name)) {
          throw __termRaised(
            new TermException(
              {
                host: "@term/data",
                form: "data-defect",
                code: exceptionCode(),
                time: exceptionTime(),
                note: "Not data",
                link: {
                  rule: concatIn01(quote(anchor.name), " is declared twice"),
                  line: 0,
                  thing: "data",
                },
                base: undefined as any,
                site: undefined as any,
                flow: [],
              },
              "@term/data/code/base.tree#data-defect",
            ),
            "read-raw @term/data/code/read.tree:97",
          )
        }
      }
      trees.push(anchor)
      continue
    }
    seenData = true
    if (kind === "mesh") {
      items.push(readMesh(root))
      continue
    }
    if (kind === "fuse") {
      entries.push({ name: "", base: { form: "graft", name: keyOf(root) } })
      continue
    }
    if (kind === "") {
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
                quote(headOf(root)),
                " is not data. A data file has host, list, mesh, tree and fuse, and nothing else",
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
        "read-raw @term/data/code/read.tree:142",
      )
    }
    entries.push(readEntry(root, kind))
  }
  if (entries.length > 0 && items.length > 0) {
    throw __termRaised(
      new TermException(
        {
          host: "@term/data",
          form: "data-defect",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Not data",
          link: {
            thing: "data",
            rule: "a file is a map of \"host\" entries or a list of \"mesh\" items, never both",
            line: 0,
          },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "@term/data/code/base.tree#data-defect",
      ),
      "read-raw @term/data/code/read.tree:160",
    )
  }
  let root: Data = { form: "hash", list: entries }
  if (items.length > 0) {
    root = { form: "array", list: items }
  }
  checkKeys(root)
  return { root: root, trees: trees }
}

function headKind(root: ScanNode): string {
  return kindOfHead(headOf(root))
}

function kindOfHead(head: string): string {
  if (head === "host" || head === "h") {
    return "host"
  }
  if (head === "list" || head === "l") {
    return "list"
  }
  if (head === "mesh" || head === "m") {
    return "mesh"
  }
  if (head === "tree" || head === "t") {
    return "tree"
  }
  if (head === "fuse" || head === "f") {
    return "fuse"
  }
  return ""
}

function headOf(root: ScanNode): string {
  if (root.form === "group") {
    const head = root.head
    return head
  } else if (root.form === "word") {
    const word = root.word
    return word
  } else if (root.form === "text") {
    return ""
  } else if (root.form === "number") {
    return ""
  } else {
    return ""
  }
}

function keyOf(root: ScanNode): string {
  if (root.form === "group") {
    const kids = root.kids
    if (kids.length === 0) {
      return ""
    }
    const first: ScanNode = listGet(kids, 0)
    if (first.form === "word") {
      const word = first.word
      return word
    } else if (first.form === "text") {
      const value = first.value
      return value
    } else if (first.form === "group") {
      const head = first.head
      const kids = first.kids
      if (kids.length === 0) {
        return head
      }
      return ""
    } else if (first.form === "number") {
      return ""
    } else {
      return ""
    }
  } else if (root.form === "word") {
    return ""
  } else if (root.form === "text") {
    return ""
  } else if (root.form === "number") {
    return ""
  } else {
    return ""
  }
}

function restOf(root: ScanNode): ScanNode[] {
  const out: ScanNode[] = ([] as ScanNode[])
  if (root.form === "group") {
    const kids = root.kids
    let index: number = 1
    while (index < kids.length) {
      out.push(listGet(kids, index))
      index = index + 1
    }
  } else if (root.form === "word") {
    return out
  } else if (root.form === "text") {
    return out
  } else if (root.form === "number") {
    return out
  } else {
    return out
  }
  return out
}

function isScalar(one: ScanNode): boolean {
  if (one.form === "word") {
    const word = one.word
    return word === "true" || (word === "false" || word === "void")
  } else if (one.form === "group") {
    const head = one.head
    const kids = one.kids
    return kids.length === 0 && (head === "true" || (head === "false" || head === "void"))
  } else if (one.form === "text") {
    return true
  } else if (one.form === "number") {
    return true
  } else {
    return true
  }
}

function readScalar(one: ScanNode): Data {
  if (one.form === "text") {
    const value = one.value
    return { form: "text", value: value }
  } else if (one.form === "number") {
    const value = one.value
    return { form: "number", value: value }
  } else if (one.form === "decimal") {
    const value = one.value
    return { form: "decimal", value: value }
  } else if (one.form === "word") {
    const word = one.word
    return readWord(word)
  } else {
    const head = one.head
    return readWord(head)
  }
}

function readWord(word: string): Data {
  if (word === "true") {
    return { form: "flag", value: true }
  }
  if (word === "false") {
    return { form: "flag", value: false }
  }
  return __termVariantBlank
}

function readEntry(root: ScanNode, kind: string): DataEntry {
  const name: string = keyOf(root)
  if (name === "") {
    if (kind === "list") {
      throw __termRaised(
        new TermException(
          {
            host: "@term/data",
            form: "data-defect",
            code: exceptionCode(),
            time: exceptionTime(),
            note: "Not data",
            link: {
              thing: "data",
              rule: "a \"list\" at this level needs a key. A nested list without one sits inside a list",
              line: 0,
            },
            base: undefined as any,
            site: undefined as any,
            flow: [],
          },
          "@term/data/code/base.tree#data-defect",
        ),
        "read-entry @term/data/code/read.tree:475",
      )
    }
    throw __termRaised(
      new TermException(
        {
          host: "@term/data",
          form: "data-defect",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Not data",
          link: { thing: "data", rule: "\"host\" needs a key", line: 0 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "@term/data/code/base.tree#data-defect",
      ),
      "read-entry @term/data/code/read.tree:478",
    )
  }
  if (keyIsWord(root) && !isKey(name)) {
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
              " is not a key. A key is a name: letters, digits and dashes, starting with a letter",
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
      "read-entry @term/data/code/read.tree:487",
    )
  }
  const rest: ScanNode[] = restOf(root)
  if (kind === "list") {
    return { name: name, base: { form: "array", list: readItems(rest, name) } }
  }
  let scalars: number = 0
  const blocks: ScanNode[] = ([] as ScanNode[])
  for (const one of rest) {
    if (isScalar(one)) {
      const __n0 = scalars + 1; if (
        !(__n0 <= 9007199254740991 && __n0 >= -9007199254740991)
      ) __termIntStop(__n0); scalars = __n0
    } else {
      blocks.push(one)
    }
  }
  if (scalars > 0 && blocks.length > 0) {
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
              " has a value and children. A scalar entry has one, a map entry has the other",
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
      "read-entry @term/data/code/read.tree:540",
    )
  }
  if (scalars > 1) {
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
              concatIn01(
                " has ",
                concatIn01(
                  integerText(scalars),
                  concatIn01(" values. A list is written ", quote(concatIn01("list ", name))),
                ),
              ),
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
      "read-entry @term/data/code/read.tree:552",
    )
  }
  if (scalars === 1) {
    return { name: name, base: readScalar(listGet(rest, 0)) }
  }
  return { name: name, base: { form: "hash", list: readEntries(blocks, name) } }
}

function readEntries(blocks: ScanNode[], owner: string): DataEntry[] {
  const out: DataEntry[] = ([] as DataEntry[])
  for (const one of blocks) {
    const kind: string = headKind(one)
    if (kind === "host" || kind === "list") {
      out.push(readEntry(one, kind))
      continue
    }
    if (kind === "fuse") {
      out.push({ name: "", base: { form: "graft", name: keyOf(one) } })
      continue
    }
    if (kind === "mesh") {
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
                "\"mesh\" is a list item and ",
                concatIn01(quote(owner), " is a map. Give it a key with \"host\""),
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
        "read-entries @term/data/code/read.tree:646",
      )
    }
    if (kind === "tree") {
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
                quote(keyOf(one)),
                concatIn01(
                  " is declared inside ",
                  concatIn01(quote(owner), ". Anchors come first, at the top"),
                ),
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
        "read-entries @term/data/code/read.tree:660",
      )
    }
    throw __termRaised(
      new TermException(
        {
          host: "@term/data",
          form: "data-defect",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Not data",
          link: { rule: notValueRule(one), line: 0, thing: "data" },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "@term/data/code/base.tree#data-defect",
      ),
      "read-entries @term/data/code/read.tree:670",
    )
  }
  return out
}

function readItems(rest: ScanNode[], owner: string): Data[] {
  const out: Data[] = ([] as Data[])
  for (const one of rest) {
    if (isScalar(one)) {
      out.push(readScalar(one))
      continue
    }
    const kind: string = headKind(one)
    if (kind === "mesh") {
      out.push(readMesh(one))
      continue
    }
    if (kind === "list") {
      if (keyIsWord(one) && (!isScalarWord(keyOf(one)) && kindOfHead(keyOf(one)) === "")) {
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
                  quote(keyOf(one)),
                  concatIn01(
                    " is a keyed list inside the list ",
                    concatIn01(quote(owner), ". A nested list has no key"),
                  ),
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
          "read-items @term/data/code/read.tree:735",
        )
      }
      out.push({ form: "array", list: readItems(kidsOf(one), owner) })
      continue
    }
    if (kind === "fuse") {
      out.push({ form: "graft", name: keyOf(one) })
      continue
    }
    if (kind === "host") {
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
                quote(owner),
                " is a list, so its items are scalars, \"mesh\" maps or \"list\" lists, never \"host\" entries",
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
        "read-items @term/data/code/read.tree:774",
      )
    }
    throw __termRaised(
      new TermException(
        {
          host: "@term/data",
          form: "data-defect",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Not data",
          link: { rule: notValueRule(one), line: 0, thing: "data" },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "@term/data/code/base.tree#data-defect",
      ),
      "read-items @term/data/code/read.tree:780",
    )
  }
  return out
}

function kidsOf(root: ScanNode): ScanNode[] {
  if (root.form === "group") {
    const kids = root.kids
    return kids
  } else if (root.form === "word") {
    return ([] as ScanNode[])
  } else if (root.form === "text") {
    return ([] as ScanNode[])
  } else if (root.form === "number") {
    return ([] as ScanNode[])
  } else {
    return ([] as ScanNode[])
  }
}

function readMesh(root: ScanNode): Data {
  return { form: "hash", list: readEntries(kidsOf(root), "mesh") }
}

function readTree(root: ScanNode): DataTree {
  const name: string = keyOf(root)
  if (name === "") {
    throw __termRaised(
      new TermException(
        {
          host: "@term/data",
          form: "data-defect",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Not data",
          link: { thing: "data", rule: "\"tree\" needs a name", line: 0 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "@term/data/code/base.tree#data-defect",
      ),
      "read-tree @term/data/code/read.tree:834",
    )
  }
  const rest: ScanNode[] = restOf(root)
  if (rest.length === 0) {
    return { name: name, hold: "hash", entries: ([] as DataEntry[]), items: ([] as Data[]) }
  }
  const first: ScanNode = listGet(rest, 0)
  const kind: string = headKind(first)
  if (kind === "host" || (kind === "list" || kind === "fuse")) {
    return { name: name, hold: "hash", entries: readEntries(rest, name), items: ([] as Data[]) }
  }
  return {
    name: name,
    hold: "list",
    entries: ([] as DataEntry[]),
    items: readItems(rest, name),
  }
}

function checkKeys(value: Data): void {
  ;{
    const __at1 = value
    if (__at1.form === "hash") {
    const list = __at1.list
    let seen: string[] = ([] as string[])
    for (const entry of list) {
      if (entry.base.form === "graft") {
        seen = ([] as string[])
        continue
      } else if (entry.base.form === "hash") {
        checkKeys(entry.base)
      } else if (entry.base.form === "array") {
        checkKeys(entry.base)
      } else if (entry.base.form === "text") {
        seen.length
      } else if (entry.base.form === "number") {
        seen.length
      } else if (entry.base.form === "decimal") {
        seen.length
      } else if (entry.base.form === "flag") {
        seen.length
      } else {
        seen.length
      }
      for (const name of seen) {
        if (name === entry.name) {
          throw __termRaised(
            new TermException(
              {
                host: "@term/data",
                form: "data-defect",
                code: exceptionCode(),
                time: exceptionTime(),
                note: "Not data",
                link: {
                  rule: concatIn01(quote(entry.name), " is given twice"),
                  line: 0,
                  thing: "data",
                },
                base: undefined as any,
                site: undefined as any,
                flow: [],
              },
              "@term/data/code/base.tree#data-defect",
            ),
            "check-keys @term/data/code/read.tree:942",
          )
        }
      }
      seen.push(entry.name)
    }
  } else if (__at1.form === "array") {
    const list = __at1.list
    for (const item of list) {
      checkKeys(item)
    }
  } else if (__at1.form === "text") {
    return
  } else if (__at1.form === "number") {
    return
  } else if (__at1.form === "decimal") {
    return
  } else if (__at1.form === "flag") {
    return
  } else if (__at1.form === "blank") {
    return
  } else {
    return
  }
  }
}

function notValueRule(one: ScanNode): string {
  if (one.form === "group") {
    const head = one.head
    const kids = one.kids
    if (kids.length === 0) {
      return concatIn01(
        quote(head),
        concatIn01(" is not a value. Text is written <", concatIn01(head, ">")),
      )
    }
    return concatIn01(
      quote(head),
      " is not data. A data file has host, list, mesh, tree and fuse, and nothing else",
    )
  } else if (one.form === "word") {
    const word = one.word
    return concatIn01(
      quote(word),
      concatIn01(" is not a value. Text is written <", concatIn01(word, ">")),
    )
  } else if (one.form === "text") {
    return "a text is a value"
  } else if (one.form === "number") {
    return "a number is a value"
  } else {
    return "a decimal is a value"
  }
}

function keyIsWord(root: ScanNode): boolean {
  if (root.form === "group") {
    const kids = root.kids
    if (kids.length === 0) {
      return false
    }
    const first: ScanNode = listGet(kids, 0)
    if (first.form === "word") {
      return true
    } else if (first.form === "group") {
      const kids = first.kids
      return kids.length === 0
    } else if (first.form === "text") {
      return false
    } else if (first.form === "number") {
      return false
    } else {
      return false
    }
  } else if (root.form === "word") {
    return false
  } else if (root.form === "text") {
    return false
  } else if (root.form === "number") {
    return false
  } else {
    return false
  }
}

function isScalarWord(word: string): boolean {
  return word === "true" || (word === "false" || word === "void")
}
