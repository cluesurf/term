export interface Pair<A = any, B = any> {
  first: A
  second: B
}

export function pairGetFirst<A, B>(self: Pair<A, B>): A {
  return self.first
}

export function pairGetSecond<A, B>(self: Pair<A, B>): B {
  return self.second
}

export function pairSwap<A, B>(self: Pair<A, B>): Pair<B, A> {
  return { first: self.second, second: self.first }
}

export function pairMapFirst<A, B, C>(self: Pair<A, B>, call: (a0: A) => C): Pair<C, B> {
  return { first: call(self.first), second: self.second }
}

export function pairMapSecond<A, B, C>(self: Pair<A, B>, call: (a0: B) => C): Pair<A, C> {
  return { first: self.first, second: call(self.second) }
}

export function pairMapBoth<A, B, C, D>(
  self: Pair<A,
  B>,
  onFirst: (a0: A) => C,
  onSecond: (a0: B) => D,
): Pair<C, D> {
  return { first: onFirst(self.first), second: onSecond(self.second) }
}
