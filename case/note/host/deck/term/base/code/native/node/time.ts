declare const Date: any
const date: any = typeof Date === "undefined" ? undefined : Date

export function epochMillis(): number {
  return date.now()
}
