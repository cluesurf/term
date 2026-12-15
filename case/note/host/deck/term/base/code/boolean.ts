export function booleanAnd(self: boolean, other: boolean): boolean {
  if (self) {
    return other
  } else {
    return false
  }
}

export function booleanOr(self: boolean, other: boolean): boolean {
  if (self) {
    return true
  } else {
    return other
  }
}

export function booleanNot(self: boolean): boolean {
  if (self) {
    return false
  } else {
    return true
  }
}
