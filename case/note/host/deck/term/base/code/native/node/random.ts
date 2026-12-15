declare const Math: any
const math: any = typeof Math === "undefined" ? undefined : Math
import { __termInt, __termIntStop } from "../../../../runtime"

export function randomNumber(): number {
  return math.random()
}

export function randomInteger(low: number, high: number): number {
  const __n0 = __termInt(high - low) + 1; if (
    !(__n0 <= 9007199254740991 && __n0 >= -9007199254740991)
  ) __termIntStop(__n0); const span: number = __n0
  const pick: any = math.floor(__termInt(math.random() * span))
  const __n1 = low + pick; if (
    !(__n1 <= 9007199254740991 && __n1 >= -9007199254740991)
  ) __termIntStop(__n1); return __n1
}
