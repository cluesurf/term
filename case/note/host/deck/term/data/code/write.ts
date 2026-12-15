import { listJoin, listLength, listPush } from "../../base/code/list"
import { concat as concatIn01 } from "../../base/code/text/string"
import { charAt, charCodeAt, replaceAll } from "../../base/code/text"
import { integerText } from "./node"
import { plainDecimal } from "../../base/code/text/number"
import { fromNumber, stringify } from "../../base/code/json"
import type { Data, DataEntry, DataTree } from "./base"

import { __termInt, __termText_length } from "../../runtime"

export function write(value: Data, trees: DataTree[] = []): string {
  const lines: string[] = ([] as string[])
  for (const anchor of trees) {
    lines.push(concatIn01("tree ", anchor.name))
    if (anchor.hold === "hash") {
      writeEntries(anchor.entries, 1, lines)
    } else {
      writeItems(anchor.items, 1, lines)
    }
    lines.push("")
  }
  if (value.form === "hash") {
    const list = value.list
    writeEntries(list, 0, lines)
  } else if (value.form === "array") {
    const list = value.list
    writeItems(list, 0, lines)
  } else if (value.form === "text") {
    lines.push(scalar(value))
  } else if (value.form === "number") {
    lines.push(scalar(value))
  } else if (value.form === "decimal") {
    lines.push(scalar(value))
  } else if (value.form === "flag") {
    lines.push(scalar(value))
  } else if (value.form === "blank") {
    lines.push(scalar(value))
  } else {
    const name = value.name
    lines.push(concatIn01("fuse ", name))
  }
  return concatIn01(listJoin(lines, "\n"), "\n")
}

function pad(depth: number): string {
  let out: string = ""
  let index: number = 0
  while (index < depth) {
    out = concatIn01(out, "  ")
    index = index + 1
  }
  return out
}

function keyText(name: string): string {
  if (isKey(name)) {
    return name
  }
  return concatIn01("<", concatIn01(escape(name), ">"))
}

export function isKey(name: string): boolean {
  if (__termText_length(name) === 0) {
    return false
  }
  let index: number = 0
  let lastDash: boolean = false
  while (index < __termText_length(name)) {
    const glyph: string = charAt(name, index)
    const lower: boolean = charCodeAt(name, index) >= 97 && charCodeAt(name, index) <= 122
    const digit: boolean = charCodeAt(name, index) >= 48 && charCodeAt(name, index) <= 57
    const dash: boolean = glyph === "-"
    if (index === 0) {
      if (!lower) {
        return false
      }
    }
    if (!(lower || (digit || dash))) {
      return false
    }
    if (dash && lastDash) {
      return false
    }
    lastDash = dash
    index = index + 1
  }
  return !lastDash
}

function writeEntries(list: DataEntry[], depth: number, out: string[]): void {
  const prefix: string = pad(depth)
  for (const entry of list) {
    const key: string = keyText(entry.name)
    if (entry.base.form === "graft") {
      const name = entry.base.name
      out.push(concatIn01(prefix, concatIn01("fuse ", name)))
    } else if (entry.base.form === "hash") {
      const list = entry.base.list
      out.push(concatIn01(prefix, concatIn01("host ", key)))
      writeEntries(list, __termInt(depth + 1), out)
    } else if (entry.base.form === "array") {
      const list = entry.base.list
      out.push(concatIn01(prefix, concatIn01("list ", key)))
      writeItems(list, __termInt(depth + 1), out)
    } else if (entry.base.form === "text") {
      out.push(entryLine(prefix, key, entry.base))
    } else if (entry.base.form === "number") {
      out.push(entryLine(prefix, key, entry.base))
    } else if (entry.base.form === "decimal") {
      out.push(entryLine(prefix, key, entry.base))
    } else if (entry.base.form === "flag") {
      out.push(entryLine(prefix, key, entry.base))
    } else {
      out.push(entryLine(prefix, key, entry.base))
    }
  }
}

function entryLine(prefix: string, key: string, value: Data): string {
  return concatIn01(
    prefix,
    concatIn01("host ", concatIn01(key, concatIn01(", ", scalar(value)))),
  )
}

function writeItems(list: Data[], depth: number, out: string[]): void {
  const prefix: string = pad(depth)
  if (list.length > 0 && allScalar(list)) {
    let line: string = prefix
    let afterWord: boolean = false
    for (const item of list) {
      const word: string = scalar(item)
      if (
        !(line === prefix)
          && (
            afterWord
              || __termInt(
                __termText_length(line) + __termInt(2 + __termText_length(word))
              ) > 78
          )
      ) {
        out.push(line)
        line = prefix
      }
      if (line === prefix) {
        line = concatIn01(line, word)
      } else {
        line = concatIn01(line, concatIn01(", ", word))
      }
      afterWord = isBareWord(item)
    }
    out.push(line)
    return
  }
  for (const item of list) {
    if (item.form === "graft") {
      const name = item.name
      out.push(concatIn01(prefix, concatIn01("fuse ", name)))
    } else if (item.form === "hash") {
      const list = item.list
      out.push(concatIn01(prefix, "mesh"))
      writeEntries(list, __termInt(depth + 1), out)
    } else if (item.form === "array") {
      const list = item.list
      out.push(concatIn01(prefix, "list"))
      writeItems(list, __termInt(depth + 1), out)
    } else if (item.form === "text") {
      out.push(concatIn01(prefix, scalar(item)))
    } else if (item.form === "number") {
      out.push(concatIn01(prefix, scalar(item)))
    } else if (item.form === "decimal") {
      out.push(concatIn01(prefix, scalar(item)))
    } else if (item.form === "flag") {
      out.push(concatIn01(prefix, scalar(item)))
    } else {
      out.push(concatIn01(prefix, scalar(item)))
    }
  }
}

function isBareWord(item: Data): boolean {
  if (item.form === "flag") {
    return true
  } else if (item.form === "blank") {
    return true
  } else {
    return false
  }
}

function allScalar(list: Data[]): boolean {
  for (const item of list) {
    if (item.form === "hash") {
      return false
    } else if (item.form === "array") {
      return false
    } else if (item.form === "graft") {
      return false
    } else if (item.form === "text") {
      continue
    } else if (item.form === "number") {
      continue
    } else if (item.form === "decimal") {
      continue
    } else if (item.form === "flag") {
      continue
    } else {
      continue
    }
  }
  return true
}

export function scalar(item: Data): string {
  if (item.form === "text") {
    const value = item.value
    return concatIn01("<", concatIn01(escape(value), ">"))
  } else if (item.form === "number") {
    const value = item.value
    return numberText(value)
  } else if (item.form === "decimal") {
    const value = item.value
    return decimalText(value)
  } else if (item.form === "flag") {
    const value = item.value
    if (value) {
      return "true"
    }
    return "false"
  } else if (item.form === "blank") {
    return "void"
  } else if (item.form === "hash") {
    return "void"
  } else if (item.form === "array") {
    return "void"
  } else {
    return "void"
  }
}

function numberText(value: number): string {
  return integerText(value)
}

function decimalText(value: number): string {
  return plainDecimal(stringify(fromNumber(value)))
}

export function escape(value: string): string {
  let out: string = replaceAll(value, "\\", "\\\\")
  out = replaceAll(out, "<", "\\<")
  out = replaceAll(out, ">", "\\>")
  out = replaceAll(out, "{", "\\{")
  out = replaceAll(out, "}", "\\}")
  out = replaceAll(out, "\n", "\\n")
  out = replaceAll(out, "\r", "\\r")
  out = replaceAll(out, "\t", "\\t")
  return out
}

export function pack(value: Data, trees: DataTree[] = []): string {
  const lines: string[] = ([] as string[])
  for (const anchor of trees) {
    const parts: string[] = ([] as string[])
    parts.push(anchor.name)
    if (anchor.hold === "hash") {
      for (const entry of anchor.entries) {
        parts.push(packEntry(entry))
      }
    } else {
      for (const item of anchor.items) {
        parts.push(packItem(item))
      }
    }
    lines.push(concatIn01("t(", concatIn01(listJoin(parts, ","), ")")))
  }
  if (value.form === "hash") {
    const list = value.list
    for (const entry of list) {
      lines.push(packEntry(entry))
    }
  } else if (value.form === "array") {
    const list = value.list
    for (const item of list) {
      lines.push(packItem(item))
    }
  } else if (value.form === "text") {
    lines.push(scalar(value))
  } else if (value.form === "number") {
    lines.push(scalar(value))
  } else if (value.form === "decimal") {
    lines.push(scalar(value))
  } else if (value.form === "flag") {
    lines.push(scalar(value))
  } else if (value.form === "blank") {
    lines.push(scalar(value))
  } else {
    const name = value.name
    lines.push(concatIn01("f(", concatIn01(name, ")")))
  }
  return concatIn01(listJoin(lines, "\n"), "\n")
}

function packEntry(entry: DataEntry): string {
  const key: string = keyText(entry.name)
  if (entry.base.form === "graft") {
    const name = entry.base.name
    return concatIn01("f(", concatIn01(name, ")"))
  } else if (entry.base.form === "hash") {
    const list = entry.base.list
    const parts: string[] = ([] as string[])
    parts.push(key)
    for (const one of list) {
      parts.push(packEntry(one))
    }
    return concatIn01("h(", concatIn01(listJoin(parts, ","), ")"))
  } else if (entry.base.form === "array") {
    const list = entry.base.list
    const parts: string[] = ([] as string[])
    parts.push(key)
    for (const one of list) {
      parts.push(packItem(one))
    }
    return concatIn01("l(", concatIn01(listJoin(parts, ","), ")"))
  } else if (entry.base.form === "text") {
    return concatIn01(
      "h(",
      concatIn01(key, concatIn01(",", concatIn01(scalar(entry.base), ")"))),
    )
  } else if (entry.base.form === "number") {
    return concatIn01(
      "h(",
      concatIn01(key, concatIn01(",", concatIn01(scalar(entry.base), ")"))),
    )
  } else if (entry.base.form === "decimal") {
    return concatIn01(
      "h(",
      concatIn01(key, concatIn01(",", concatIn01(scalar(entry.base), ")"))),
    )
  } else if (entry.base.form === "flag") {
    return concatIn01(
      "h(",
      concatIn01(key, concatIn01(",", concatIn01(scalar(entry.base), ")"))),
    )
  } else {
    return concatIn01(
      "h(",
      concatIn01(key, concatIn01(",", concatIn01(scalar(entry.base), ")"))),
    )
  }
}

function packItem(item: Data): string {
  if (item.form === "graft") {
    const name = item.name
    return concatIn01("f(", concatIn01(name, ")"))
  } else if (item.form === "hash") {
    const list = item.list
    const parts: string[] = ([] as string[])
    for (const one of list) {
      parts.push(packEntry(one))
    }
    return concatIn01("m(", concatIn01(listJoin(parts, ","), ")"))
  } else if (item.form === "array") {
    const list = item.list
    const parts: string[] = ([] as string[])
    for (const one of list) {
      parts.push(packItem(one))
    }
    return concatIn01("l(", concatIn01(listJoin(parts, ","), ")"))
  } else if (item.form === "text") {
    return scalar(item)
  } else if (item.form === "number") {
    return scalar(item)
  } else if (item.form === "decimal") {
    return scalar(item)
  } else if (item.form === "flag") {
    return scalar(item)
  } else {
    return scalar(item)
  }
}
