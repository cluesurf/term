import { error } from "../../base/code/log"
import type { Exception } from "../../base/code/exception"

import { __termCaught, __TermStop } from "../../runtime"

export function reportRaise(place: string, problem: Exception<any>): void {
  try {
    error(`${place}: ${problem.form}: ${problem.note}`)
  } catch (unlogged: any) { if (unlogged?.name === "__TermStop") throw unlogged; unlogged = __termCaught(unlogged);
    const skip: number = 0
  }
}
