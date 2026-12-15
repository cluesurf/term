import { removePath } from "../native/node/file/remove"
import { raiseFileFailure } from "./failure"

import { __termReadPast } from "../../../runtime"

export function removeAll(path: string): void {
  const raw: string[] = removePath(path)
  raiseFileFailure(raw, (3 < raw.length ? raw[3]! : __termReadPast(raw, 3)))
}
