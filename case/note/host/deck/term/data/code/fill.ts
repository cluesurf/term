import { fromDynamic, toDynamic } from "./json"
import { listGet, listLength } from "../../base/code/list"
import { endsWith as endsWithIn00, substring } from "../../base/code/text"
import { concat as concatIn01 } from "../../base/code/text/string"
import { integerText } from "./node"
import { exceptionCode, exceptionTime } from "../../base/code/exception"
import type { Data } from "./base"

import {
  TermException,
  __termRaised,
  __termInt,
  __termIntStop,
  __termText_length,
} from "../../runtime"

export function fill(value: Data, shape: Data): any {
  checkShape(value, shape, "")
  return toDynamic(value, true)
}

export function melt(value: any): Data {
  return fromDynamic(value)
}

function checkShape(value: Data, shape: Data, path: string): void {
  if (shape.form === "text") {
    const kind = shape.value
    checkKind(value, kind, path)
  } else if (shape.form === "hash") {
    const expected = shape.list
    ;{
      const __at2 = value
      if (__at2.form === "hash") {
      const present = __at2.list
      for (const want of expected) {
        let found: boolean = false
        for (const entry of present) {
          if (entry.name === want.name) {
            found = true
            checkShape(entry.base, want.base, joinPath(path, want.name))
          }
        }
        if (!found && !isOptional(want.base)) {
          refuse(joinPath(path, want.name), "is missing")
        }
      }
      for (const entry of present) {
        let known: boolean = false
        for (const want of expected) {
          if (entry.name === want.name) {
            known = true
          }
        }
        if (!known) {
          refuse(joinPath(path, entry.name), "is not in the shape")
        }
      }
    } else if (__at2.form === "array") {
      refuse(path, "is a list where a map belongs")
    } else if (__at2.form === "text") {
      refuse(path, "is a scalar where a map belongs")
    } else if (__at2.form === "number") {
      refuse(path, "is a scalar where a map belongs")
    } else if (__at2.form === "decimal") {
      refuse(path, "is a scalar where a map belongs")
    } else if (__at2.form === "flag") {
      refuse(path, "is a scalar where a map belongs")
    } else if (__at2.form === "blank") {
      refuse(path, "is void where a map belongs")
    } else {
      refuse(path, "is an unexpanded fuse")
    }
    }
  } else if (shape.form === "array") {
    const items = shape.list
    ;{
      const __at2 = value
      if (__at2.form === "array") {
      const present = __at2.list
      if (items.length > 0) {
        let index: number = 0
        for (const item of present) {
          checkShape(item, listGet(items, 0), joinPath(path, indexText(index)))
          const __n0 = index + 1; if (
            !(__n0 <= 9007199254740991 && __n0 >= -9007199254740991)
          ) __termIntStop(__n0); index = __n0
        }
      }
    } else if (__at2.form === "hash") {
      refuse(path, "is a map where a list belongs")
    } else if (__at2.form === "text") {
      refuse(path, "is a scalar where a list belongs")
    } else if (__at2.form === "number") {
      refuse(path, "is a scalar where a list belongs")
    } else if (__at2.form === "decimal") {
      refuse(path, "is a scalar where a list belongs")
    } else if (__at2.form === "flag") {
      refuse(path, "is a scalar where a list belongs")
    } else if (__at2.form === "blank") {
      refuse(path, "is void where a list belongs")
    } else {
      refuse(path, "is an unexpanded fuse")
    }
    }
  } else if (shape.form === "number") {
    refuse(path, "has a shape that is not a shape")
  } else if (shape.form === "decimal") {
    refuse(path, "has a shape that is not a shape")
  } else if (shape.form === "flag") {
    refuse(path, "has a shape that is not a shape")
  } else if (shape.form === "blank") {
    refuse(path, "has a shape that is not a shape")
  } else {
    refuse(path, "has a shape that is not a shape")
  }
}

function checkKind(value: Data, kind: string, path: string): void {
  const want: string = plainKind(kind)
  const have: string = kindName(value)
  if (want === "any" || want === have) {
    return
  }
  if (have === "blank" && endsWithIn00(kind, "?")) {
    return
  }
  if (want === "decimal" && have === "number") {
    return
  }
  refuse(
    path,
    concatIn01("is ", concatIn01(have, concatIn01(" where ", concatIn01(want, " belongs")))),
  )
}

function kindName(value: Data): string {
  ;{
    const __at1 = value
    if (__at1.form === "hash") {
    return "map"
  } else if (__at1.form === "array") {
    return "list"
  } else if (__at1.form === "text") {
    return "text"
  } else if (__at1.form === "number") {
    return "number"
  } else if (__at1.form === "decimal") {
    return "decimal"
  } else if (__at1.form === "flag") {
    return "flag"
  } else if (__at1.form === "blank") {
    return "blank"
  } else {
    return "fuse"
  }
  }
}

function isOptional(shape: Data): boolean {
  if (shape.form === "text") {
    const value = shape.value
    return endsWithIn00(value, "?")
  } else if (shape.form === "hash") {
    return false
  } else if (shape.form === "array") {
    return false
  } else if (shape.form === "number") {
    return false
  } else if (shape.form === "decimal") {
    return false
  } else if (shape.form === "flag") {
    return false
  } else if (shape.form === "blank") {
    return false
  } else {
    return false
  }
}

function plainKind(kind: string): string {
  if (endsWithIn00(kind, "?")) {
    return substring(kind, 0, __termInt(__termText_length(kind) - 1))
  }
  return kind
}

function joinPath(path: string, key: string): string {
  if (__termText_length(path) === 0) {
    return key
  }
  return concatIn01(path, concatIn01("/", key))
}

function indexText(index: number): string {
  return integerText(index)
}

function refuse(path: string, reason: string): void {
  throw __termRaised(
    new TermException(
      {
        host: "@term/data",
        form: "data-mismatch",
        code: exceptionCode(),
        time: exceptionTime(),
        note: "Data does not fit the shape",
        link: { thing: "data", path: path, reason: reason },
        base: undefined as any,
        site: undefined as any,
        flow: [],
      },
      "@term/data/code/base.tree#data-mismatch",
    ),
    "refuse @term/data/code/fill.tree:411",
  )
}
