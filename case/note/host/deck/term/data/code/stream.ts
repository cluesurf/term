import { split, startsWith as startsWithIn00, trim as trimIn00 } from "../../base/code/text"
import { readRaw } from "./read"
import { exceptionCode, exceptionTime } from "../../base/code/exception"
import { expandWith } from "./fuse"
import { listContains, listGet, listLength, listPush, listSet } from "../../base/code/list"
import { pack } from "./write"
import { concat as concatIn01 } from "../../base/code/text/string"
import type { Data, DataEntry, DataFile, DataTree } from "./base"
import type { Maybe } from "../../base/code/maybe"

import {
  TermException,
  __termRaised,
  __termInt,
  __termShare,
  __termText_length,
} from "../../runtime"

const __termVariantNone = Object.freeze({ form: "none" as const })

export interface StreamReader {
  trees: DataTree[]
  hold: string
  count: number
}

export function makeReader(): StreamReader {
  return __termShare({ trees: ([] as DataTree[]), hold: "", count: 0 })
}

export function feed(reader: StreamReader, line: string): Maybe<Data> {
  const clean: string = trimIn00(line)
  if (__termText_length(clean) === 0 || startsWithIn00(clean, "#")) {
    return __termVariantNone
  }
  const file: DataFile = readRaw(clean)
  for (const anchor of file.trees) {
    putTree(reader.trees, anchor)
  }
  const kind: string = kindOf(file.root)
  if (kind === "") {
    return __termVariantNone
  }
  if (reader.hold === "") {
    reader.hold = kind
  }
  if (!(reader.hold === kind)) {
    throw __termRaised(
      new TermException(
        {
          host: "@term/data",
          form: "data-defect",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Not data",
          link: {
            rule: "a stream is a map of h( entries or a list of m( items, never both",
            line: __termInt(reader.count + 1),
            thing: "data",
          },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "@term/data/code/base.tree#data-defect",
      ),
      "feed @term/data/code/stream.tree:116",
    )
  }
  reader.count = __termInt(reader.count + 1)
  return { form: "some", value: expandWith(file.root, reader.trees) }
}

function kindOf(value: Data): string {
  ;{
    const __at1 = value
    if (__at1.form === "hash") {
    const list = __at1.list
    if (list.length === 0) {
      return ""
    }
    return "hash"
  } else if (__at1.form === "array") {
    return "list"
  } else if (__at1.form === "text") {
    return "scalar"
  } else if (__at1.form === "number") {
    return "scalar"
  } else if (__at1.form === "decimal") {
    return "scalar"
  } else if (__at1.form === "flag") {
    return "scalar"
  } else if (__at1.form === "blank") {
    return "scalar"
  } else {
    return "scalar"
  }
  }
}

function putTree(trees: DataTree[], anchor: DataTree): void {
  let index: number = 0
  while (index < trees.length) {
    const present: DataTree = listGet(trees, index)
    if (present.name === anchor.name) {
      listSet(trees, index, anchor)
      return
    }
    index = index + 1
  }
  trees.push(anchor)
}

export function readLines(input: string): Data {
  const reader: StreamReader = makeReader()
  const entries: DataEntry[] = ([] as DataEntry[])
  const items: Data[] = ([] as Data[])
  for (const line of split(input, "\n")) {
    const found: Maybe<Data> = feed(reader, line)
    if (found.form === "none") {
      continue
    } else {
      const value = found.value
      ;{
        const __at3 = value
        if (__at3.form === "hash") {
        const list = __at3.list
        for (const entry of list) {
          entries.push(entry)
        }
      } else if (__at3.form === "array") {
        const list = __at3.list
        for (const item of list) {
          items.push(item)
        }
      } else if (__at3.form === "text") {
        continue
      } else if (__at3.form === "number") {
        continue
      } else if (__at3.form === "decimal") {
        continue
      } else if (__at3.form === "flag") {
        continue
      } else if (__at3.form === "blank") {
        continue
      } else {
        continue
      }
      }
    }
  }
  if (reader.hold === "list") {
    return { form: "array", list: items }
  }
  return { form: "hash", list: entries }
}

export interface StreamWriter {
  sent: string[]
}

export function makeWriter(): StreamWriter {
  return { sent: ([] as string[]) }
}

export function emit(writer: StreamWriter, value: Data, trees: DataTree[] = []): string {
  const needed: DataTree[] = ([] as DataTree[])
  collectTrees(value, trees, writer.sent, needed)
  let head: string = ""
  if (needed.length > 0) {
    head = pack({ form: "hash", list: ([] as DataEntry[]) }, needed)
  }
  return concatIn01(head, pack(value, ([] as DataTree[])))
}

function collectTrees(
  value: Data,
  trees: DataTree[],
  sent: string[],
  needed: DataTree[],
): void {
  ;{
    const __at1 = value
    if (__at1.form === "graft") {
    const name = __at1.name
    if (listContains(sent, name)) {
      return
    }
    sent.push(name)
    for (const anchor of trees) {
      if (anchor.name === name) {
        for (const entry of anchor.entries) {
          collectTrees(entry.base, trees, sent, needed)
        }
        for (const item of anchor.items) {
          collectTrees(item, trees, sent, needed)
        }
        needed.push(anchor)
      }
    }
  } else if (__at1.form === "hash") {
    const list = __at1.list
    for (const entry of list) {
      collectTrees(entry.base, trees, sent, needed)
    }
  } else if (__at1.form === "array") {
    const list = __at1.list
    for (const item of list) {
      collectTrees(item, trees, sent, needed)
    }
  } else if (__at1.form === "text") {
    return
  } else if (__at1.form === "number") {
    return
  } else if (__at1.form === "decimal") {
    return
  } else if (__at1.form === "flag") {
    return
  } else {
    return
  }
  }
}

export function writeLines(value: Data, trees: DataTree[] = []): string {
  return emit(makeWriter(), value, trees)
}
