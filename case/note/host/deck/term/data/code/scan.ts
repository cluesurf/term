import { charAt, charCodeAt, split, startsWith as startsWithIn00, trim as trimIn00, trimEnd } from "../../base/code/text"
import { listGet, listJoin, listLength, listPop, listPush, listSlice } from "../../base/code/list"
import { exceptionCode, exceptionTime } from "../../base/code/exception"
import { count } from "../../base/code/bytes"
import { asNumber, parse } from "../../base/code/json"
import { parseInteger as parseIntegerIn01 } from "./node"
import type { ScanNode } from "./node"

import {
  TermException,
  __termRaised,
  __termInt,
  __termIntStop,
  __termText_length,
} from "../../runtime"

const __termVariantComma = Object.freeze({ form: "comma" as const })

const __termVariantOpen = Object.freeze({ form: "open" as const })

const __termVariantClose = Object.freeze({ form: "close" as const })

export type Token =
  | { form: "word"; word: string }
  | { form: "text"; value: string }
  | { form: "number"; value: number }
  | { form: "decimal"; value: number }
  | { form: "open" }
  | { form: "close" }
  | { form: "comma" }

export interface ScannedLine {
  depth: number
  line: number
  nodes: ScanNode[]
}

export function scan(input: string): ScanNode[] {
  const lines: string[] = split(input, "\n")
  const stack: ScannedLine[] = ([] as ScannedLine[])
  const roots: ScanNode[] = ([] as ScanNode[])
  let index: number = 0
  while (index < lines.length) {
    const raw: string = listGet(lines, index)
    const __n0 = index + 1; if (
      !(__n0 <= 9007199254740991 && __n0 >= -9007199254740991)
    ) __termIntStop(__n0); const number: number = __n0
    index = number
    const line: string = trimEnd(raw)
    if (line === "" || startsWithIn00(trimIn00(line), "#")) {
      continue
    }
    const depth: number = depthOf(line)
    const nodes: ScanNode[] = scanLine(trimIn00(line), number)
    while (stack.length > 0) {
      const top: ScannedLine = listGet(stack, __termInt(stack.length - 1))
      if (top.depth >= depth) {
        listPop(stack)
      } else {
        break
      }
    }
    if (stack.length === 0) {
      for (const one of nodes) {
        roots.push(one)
      }
    } else {
      const parent: ScannedLine = listGet(stack, __termInt(stack.length - 1))
      for (const one of nodes) {
        attach(parent.nodes, one)
      }
    }
    if (nodes.length > 0) {
      const owner: ScanNode[] = ([] as ScanNode[])
      owner.push(listGet(nodes, 0))
      stack.push({ depth: depth, line: number, nodes: owner })
    }
  }
  return roots
}

function attach(parents: ScanNode[], child: ScanNode): void {
  const head: ScanNode = listGet(parents, 0)
  if (head.form === "group") {
    const kids = head.kids
    kids.push(child)
  } else if (head.form === "word") {
    throw __termRaised(
      new TermException(
        {
          host: "@term/data",
          form: "data-defect",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Not data",
          link: { thing: "data", rule: "a value has no children", line: 0 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "@term/data/code/base.tree#data-defect",
      ),
      "attach @term/data/code/scan.tree:203",
    )
  } else if (head.form === "text") {
    throw __termRaised(
      new TermException(
        {
          host: "@term/data",
          form: "data-defect",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Not data",
          link: { thing: "data", rule: "a value has no children", line: 0 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "@term/data/code/base.tree#data-defect",
      ),
      "attach @term/data/code/scan.tree:207",
    )
  } else if (head.form === "number") {
    throw __termRaised(
      new TermException(
        {
          host: "@term/data",
          form: "data-defect",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Not data",
          link: { thing: "data", rule: "a value has no children", line: 0 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "@term/data/code/base.tree#data-defect",
      ),
      "attach @term/data/code/scan.tree:211",
    )
  } else {
    throw __termRaised(
      new TermException(
        {
          host: "@term/data",
          form: "data-defect",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Not data",
          link: { thing: "data", rule: "a value has no children", line: 0 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "@term/data/code/base.tree#data-defect",
      ),
      "attach @term/data/code/scan.tree:215",
    )
  }
}

function depthOf(line: string): number {
  const size: number = __termText_length(line)
  let count: number = 0
  while (count < size && charAt(line, count) === " ") {
    const __n1 = count + 1; if (
      !(__n1 <= 9007199254740991 && __n1 >= -9007199254740991)
    ) __termIntStop(__n1); count = __n1
  }
  if (count % 2 === 1) {
    throw __termRaised(
      new TermException(
        {
          host: "@term/data",
          form: "data-defect",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Not data",
          link: { thing: "data", rule: "indentation is two spaces per level", line: 0 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "@term/data/code/base.tree#data-defect",
      ),
      "depth-of @term/data/code/scan.tree:252",
    )
  }
  return Math.trunc(count / 2)
}

function tokenize(line: string, number: number): Token[] {
  const out: Token[] = ([] as Token[])
  const glyphs: string[] = split(line, "")
  const size: number = glyphs.length
  let index: number = 0
  while (index < size) {
    const glyph: string = listGet(glyphs, index)
    if (glyph === " ") {
      const __n2 = index + 1; if (
        !(__n2 <= 9007199254740991 && __n2 >= -9007199254740991)
      ) __termIntStop(__n2); index = __n2
      continue
    }
    if (glyph === "#") {
      break
    }
    if (glyph === ",") {
      out.push(__termVariantComma)
      const __n3 = index + 1; if (
        !(__n3 <= 9007199254740991 && __n3 >= -9007199254740991)
      ) __termIntStop(__n3); index = __n3
      continue
    }
    if (glyph === "(") {
      out.push(__termVariantOpen)
      const __n4 = index + 1; if (
        !(__n4 <= 9007199254740991 && __n4 >= -9007199254740991)
      ) __termIntStop(__n4); index = __n4
      continue
    }
    if (glyph === ")") {
      out.push(__termVariantClose)
      const __n5 = index + 1; if (
        !(__n5 <= 9007199254740991 && __n5 >= -9007199254740991)
      ) __termIntStop(__n5); index = __n5
      continue
    }
    if (glyph === "<") {
      const pieces: string[] = ([] as string[])
      const __n6 = index + 1; if (
        !(__n6 <= 9007199254740991 && __n6 >= -9007199254740991)
      ) __termIntStop(__n6); index = __n6
      let closed: boolean = false
      while (!closed && index < size) {
        const inner: string = listGet(glyphs, index)
        if (inner === "\\") {
          let next: string = ""
          if (__termInt(index + 1) < size) {
            next = listGet(glyphs, __termInt(index + 1))
          }
          pieces.push(unescape(next))
          const __n7 = index + 2; if (
            !(__n7 <= 9007199254740991 && __n7 >= -9007199254740991)
          ) __termIntStop(__n7); index = __n7
          continue
        }
        if (inner === ">") {
          closed = true
          const __n8 = index + 1; if (
            !(__n8 <= 9007199254740991 && __n8 >= -9007199254740991)
          ) __termIntStop(__n8); index = __n8
          continue
        }
        pieces.push(inner)
        const __n9 = index + 1; if (
          !(__n9 <= 9007199254740991 && __n9 >= -9007199254740991)
        ) __termIntStop(__n9); index = __n9
      }
      if (!closed) {
        throw __termRaised(
          new TermException(
            {
              host: "@term/data",
              form: "data-defect",
              code: exceptionCode(),
              time: exceptionTime(),
              note: "Not data",
              link: { thing: "data", rule: "a text is closed on its line", line: number },
              base: undefined as any,
              site: undefined as any,
              flow: [],
            },
            "@term/data/code/base.tree#data-defect",
          ),
          "tokenize @term/data/code/scan.tree:431",
        )
      }
      out.push({ form: "text", value: listJoin(pieces, "") })
      continue
    }
    const start: number = index
    while (index < size && !isBreak(listGet(glyphs, index))) {
      const __n10 = index + 1; if (
        !(__n10 <= 9007199254740991 && __n10 >= -9007199254740991)
      ) __termIntStop(__n10); index = __n10
    }
    const word: string = listJoin(listSlice(glyphs, start, index), "")
    out.push(classify(word))
  }
  return out
}

function isBreak(glyph: string): boolean {
  return glyph === " " || (glyph === "," || (glyph === "(" || glyph === ")"))
}

function unescape(glyph: string): string {
  if (glyph === "n") {
    return "\n"
  }
  if (glyph === "r") {
    return "\r"
  }
  if (glyph === "t") {
    return "\t"
  }
  return glyph
}

function classify(word: string): Token {
  const first: number = charCodeAt(word, 0)
  let digit: boolean = isDigit(first)
  if (charAt(word, 0) === "-" && __termText_length(word) > 1) {
    digit = isDigit(charCodeAt(word, 1))
  }
  if (!digit) {
    return { form: "word", word: word }
  }
  if (__termText_length(word) > 2 && (charAt(
    word,
    0,
  ) === "0" && isRadixMark(charAt(word, 1)))) {
    return { form: "number", value: parseRadix(word) }
  }
  if (containsDot(word)) {
    return { form: "decimal", value: asNumber(parse(word)) }
  }
  return { form: "number", value: parseIntegerIn01(word) }
}

function isDigit(code: number): boolean {
  return code >= 48 && code <= 57
}

function isRadixMark(glyph: string): boolean {
  return glyph === "x" || (glyph === "b" || glyph === "o")
}

function containsDot(word: string): boolean {
  let index: number = 0
  while (index < __termText_length(word)) {
    if (charAt(word, index) === ".") {
      return true
    }
    index = index + 1
  }
  return false
}

function parseRadix(word: string): number {
  const mark: string = charAt(word, 1)
  let radix: number = 16
  if (mark === "b") {
    radix = 2
  }
  if (mark === "o") {
    radix = 8
  }
  let value: number = 0
  let index: number = 2
  while (index < __termText_length(word)) {
    const code: number = charCodeAt(word, index)
    let digit: number = 0
    if (isDigit(code)) {
      const __n11 = code - 48; if (
        !(__n11 <= 9007199254740991 && __n11 >= -9007199254740991)
      ) __termIntStop(__n11); digit = __n11
    } else {
      digit = __termInt(code - 55) % 32
    }
    const __n12 = __termInt(value * radix) + digit; if (
      !(__n12 <= 9007199254740991 && __n12 >= -9007199254740991)
    ) __termIntStop(__n12); value = __n12
    index = index + 1
  }
  return value
}

function scanLine(line: string, number: number): ScanNode[] {
  const tokens: Token[] = tokenize(line, number)
  let position: number = 0
  const out: ScanNode[] = ([] as ScanNode[])
  const head: ScannedItem = scanItem(tokens, position, number)
  position = head.next
  out.push(head.node)
  const headed: boolean = isGroup(head.node)
  while (position < tokens.length) {
    const token: Token = listGet(tokens, position)
    if (token.form === "comma") {
      const __n13 = position + 1; if (
        !(__n13 <= 9007199254740991 && __n13 >= -9007199254740991)
      ) __termIntStop(__n13); position = __n13
    } else if (token.form === "close") {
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
              rule: "a closing parenthesis has no opening one",
              line: number,
            },
            base: undefined as any,
            site: undefined as any,
            flow: [],
          },
          "@term/data/code/base.tree#data-defect",
        ),
        "scan-line @term/data/code/scan.tree:768",
      )
    } else if (token.form === "open") {
      throw __termRaised(
        new TermException(
          {
            host: "@term/data",
            form: "data-defect",
            code: exceptionCode(),
            time: exceptionTime(),
            note: "Not data",
            link: { thing: "data", rule: "a parenthesis follows a word", line: number },
            base: undefined as any,
            site: undefined as any,
            flow: [],
          },
          "@term/data/code/base.tree#data-defect",
        ),
        "scan-line @term/data/code/scan.tree:772",
      )
    } else if (token.form === "word") {
      const item: ScannedItem = scanItem(tokens, position, number)
      position = item.next
      if (headed) {
        attachItem(head.node, item.node)
      } else {
        out.push(item.node)
      }
    } else if (token.form === "text") {
      const item: ScannedItem = scanItem(tokens, position, number)
      position = item.next
      if (headed) {
        attachItem(head.node, item.node)
      } else {
        out.push(item.node)
      }
    } else if (token.form === "number") {
      const item: ScannedItem = scanItem(tokens, position, number)
      position = item.next
      if (headed) {
        attachItem(head.node, item.node)
      } else {
        out.push(item.node)
      }
    } else {
      const item: ScannedItem = scanItem(tokens, position, number)
      position = item.next
      if (headed) {
        attachItem(head.node, item.node)
      } else {
        out.push(item.node)
      }
    }
  }
  return out
}

function isGroup(one: ScanNode): boolean {
  if (one.form === "group") {
    return true
  } else if (one.form === "word") {
    return false
  } else if (one.form === "text") {
    return false
  } else if (one.form === "number") {
    return false
  } else {
    return false
  }
}

function attachItem(owner: ScanNode, item: ScanNode): void {
  if (owner.form === "group") {
    const kids = owner.kids
    kids.push(item)
  } else if (owner.form === "word") {
    throw __termRaised(
      new TermException(
        {
          host: "@term/data",
          form: "data-defect",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Not data",
          link: { thing: "data", rule: "a value has no children", line: 0 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "@term/data/code/base.tree#data-defect",
      ),
      "attach-item @term/data/code/scan.tree:884",
    )
  } else if (owner.form === "text") {
    throw __termRaised(
      new TermException(
        {
          host: "@term/data",
          form: "data-defect",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Not data",
          link: { thing: "data", rule: "a value has no children", line: 0 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "@term/data/code/base.tree#data-defect",
      ),
      "attach-item @term/data/code/scan.tree:888",
    )
  } else if (owner.form === "number") {
    throw __termRaised(
      new TermException(
        {
          host: "@term/data",
          form: "data-defect",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Not data",
          link: { thing: "data", rule: "a value has no children", line: 0 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "@term/data/code/base.tree#data-defect",
      ),
      "attach-item @term/data/code/scan.tree:892",
    )
  } else {
    throw __termRaised(
      new TermException(
        {
          host: "@term/data",
          form: "data-defect",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Not data",
          link: { thing: "data", rule: "a value has no children", line: 0 },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "@term/data/code/base.tree#data-defect",
      ),
      "attach-item @term/data/code/scan.tree:896",
    )
  }
}

export interface ScannedItem {
  node: ScanNode
  next: number
}

function scanItem(tokens: Token[], position: number, number: number): ScannedItem {
  const token: Token = listGet(tokens, position)
  if (token.form === "text") {
    const value = token.value
    return { node: { form: "text", value: value }, next: __termInt(position + 1) }
  } else if (token.form === "number") {
    const value = token.value
    return { node: { form: "number", value: value }, next: __termInt(position + 1) }
  } else if (token.form === "decimal") {
    const value = token.value
    return { node: { form: "decimal", value: value }, next: __termInt(position + 1) }
  } else if (token.form === "comma") {
    throw __termRaised(
      new TermException(
        {
          host: "@term/data",
          form: "data-defect",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Not data",
          link: { thing: "data", rule: "a comma needs a value before it", line: number },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "@term/data/code/base.tree#data-defect",
      ),
      "scan-item @term/data/code/scan.tree:953",
    )
  } else if (token.form === "open") {
    throw __termRaised(
      new TermException(
        {
          host: "@term/data",
          form: "data-defect",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Not data",
          link: { thing: "data", rule: "a parenthesis follows a word", line: number },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "@term/data/code/base.tree#data-defect",
      ),
      "scan-item @term/data/code/scan.tree:957",
    )
  } else if (token.form === "close") {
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
            rule: "a closing parenthesis has no opening one",
            line: number,
          },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "@term/data/code/base.tree#data-defect",
      ),
      "scan-item @term/data/code/scan.tree:961",
    )
  } else {
    const word = token.word
    const kids: ScanNode[] = ([] as ScanNode[])
    const __n14 = position + 1; if (
      !(__n14 <= 9007199254740991 && __n14 >= -9007199254740991)
    ) __termIntStop(__n14); let next: number = __n14
    if (next < tokens.length) {
      const after: Token = listGet(tokens, next)
      if (after.form === "open") {
        const __n15 = next + 1; if (
          !(__n15 <= 9007199254740991 && __n15 >= -9007199254740991)
        ) __termIntStop(__n15); next = __n15
        let closed: boolean = false
        while (!closed && next < tokens.length) {
          const inner: Token = listGet(tokens, next)
          if (inner.form === "close") {
            closed = true
            const __n16 = next + 1; if (
              !(__n16 <= 9007199254740991 && __n16 >= -9007199254740991)
            ) __termIntStop(__n16); next = __n16
          } else if (inner.form === "comma") {
            const __n17 = next + 1; if (
              !(__n17 <= 9007199254740991 && __n17 >= -9007199254740991)
            ) __termIntStop(__n17); next = __n17
          } else if (inner.form === "open") {
            throw __termRaised(
              new TermException(
                {
                  host: "@term/data",
                  form: "data-defect",
                  code: exceptionCode(),
                  time: exceptionTime(),
                  note: "Not data",
                  link: { thing: "data", rule: "a parenthesis follows a word", line: number },
                  base: undefined as any,
                  site: undefined as any,
                  flow: [],
                },
                "@term/data/code/base.tree#data-defect",
              ),
              "scan-item @term/data/code/scan.tree:1018",
            )
          } else if (inner.form === "word") {
            const item: ScannedItem = scanItem(tokens, next, number)
            kids.push(item.node)
            next = item.next
          } else if (inner.form === "text") {
            const item: ScannedItem = scanItem(tokens, next, number)
            kids.push(item.node)
            next = item.next
          } else if (inner.form === "number") {
            const item: ScannedItem = scanItem(tokens, next, number)
            kids.push(item.node)
            next = item.next
          } else {
            const item: ScannedItem = scanItem(tokens, next, number)
            kids.push(item.node)
            next = item.next
          }
        }
        if (!closed) {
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
                  rule: "a parenthesis must be closed on the line it opens",
                  line: number,
                },
                base: undefined as any,
                site: undefined as any,
                flow: [],
              },
              "@term/data/code/base.tree#data-defect",
            ),
            "scan-item @term/data/code/scan.tree:1070",
          )
        }
      } else if (after.form === "word") {
        const item: ScannedItem = scanItem(tokens, next, number)
        kids.push(item.node)
        next = item.next
      } else if (after.form === "text") {
        const item: ScannedItem = scanItem(tokens, next, number)
        kids.push(item.node)
        next = item.next
      } else if (after.form === "comma") {
        const skip: number = next
      } else if (after.form === "close") {
        const skip: number = next
      } else if (after.form === "number") {
        const skip: number = next
      } else {
        const skip: number = next
      }
    }
    return { node: { form: "group", head: word, kids: kids }, next: next }
  }
}
