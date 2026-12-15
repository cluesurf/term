import { __termText_compare } from "../../runtime"

const __termVariantGreater = Object.freeze({ form: "greater" as const })

const __termVariantEqual = Object.freeze({ form: "equal" as const })

const __termVariantLess = Object.freeze({ form: "less" as const })

export type Ordering =
  | { form: "less" }
  | { form: "equal" }
  | { form: "greater" }

export function orderingIsLess(self: Ordering): boolean {
  if (self.form === "less") {
    return true
  } else if (self.form === "equal") {
    return false
  } else {
    return false
  }
}

export function orderingIsEqual(self: Ordering): boolean {
  if (self.form === "equal") {
    return true
  } else if (self.form === "less") {
    return false
  } else {
    return false
  }
}

export function orderingIsGreater(self: Ordering): boolean {
  if (self.form === "greater") {
    return true
  } else if (self.form === "less") {
    return false
  } else {
    return false
  }
}

export function orderingReverse(self: Ordering): Ordering {
  if (self.form === "less") {
    return __termVariantGreater
  } else if (self.form === "equal") {
    return __termVariantEqual
  } else {
    return __termVariantLess
  }
}

export function fromNumbers(left: number, right: number): Ordering {
  if (left < right) {
    return __termVariantLess
  } else {
    if (left > right) {
      return __termVariantGreater
    } else {
      return __termVariantEqual
    }
  }
}

export function fromTexts(left: string, right: string): Ordering {
  const sign: number = __termText_compare(left, right)
  if (sign < 0) {
    return __termVariantLess
  } else {
    if (sign > 0) {
      return __termVariantGreater
    } else {
      return __termVariantEqual
    }
  }
}
