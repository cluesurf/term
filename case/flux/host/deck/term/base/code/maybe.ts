import { TermException, __termRaised } from "../../runtime"

const __termVariantNone = Object.freeze({ form: "none" as const })

export type Maybe<T = any> =
  | { form: "some"; value: T }
  | { form: "none" }

export function maybeIsSome<T>(self: Maybe<T>): boolean {
  if (self.form === "some") {
    return true
  } else {
    return false
  }
}

export function maybeIsNone<T>(self: Maybe<T>): boolean {
  if (self.form === "some") {
    return false
  } else {
    return true
  }
}

export function maybeUnwrapOr<T>(self: Maybe<T>, fallback: T): T {
  if (self.form === "some") {
    return self.value
  } else {
    return fallback
  }
}

export function maybeMap<T, S>(self: Maybe<T>, call: (a0: T) => S): Maybe<S> {
  if (self.form === "some") {
    return { form: "some", value: call(self.value) }
  } else {
    return __termVariantNone
  }
}

export function maybeAndThen<T, S>(
  self: Maybe<T>,
  call: (a0: T) => Maybe<number>,
): Maybe<number> {
  if (self.form === "some") {
    return call(self.value)
  } else {
    return __termVariantNone
  }
}

export function maybeOrElse<T>(self: Maybe<T>, fallback: Maybe<T>): Maybe<T> {
  if (self.form === "some") {
    return self
  } else {
    return fallback
  }
}

export function maybeFilter<T>(self: Maybe<T>, test: (a0: T) => boolean): Maybe<T> {
  if (self.form === "some") {
    if (test(self.value)) {
      return self
    } else {
      return __termVariantNone
    }
  } else {
    return __termVariantNone
  }
}

export function maybeGetOrElse<T>(self: Maybe<T>, fallback: () => T): T {
  if (self.form === "some") {
    return self.value
  } else {
    return fallback()
  }
}

export function maybeUnwrap<T>(self: Maybe<T>): T {
  if (self.form === "some") {
    return self.value
  } else {
    throw __termRaised(
      new TermException({
        host: "",
        form: "failure",
        note: "unwrap of none",
        code: "",
        time: Date.now(),
        link: {},
      }),
      "unwrap @term/base/code/maybe.tree:125",
    )
  }
}
