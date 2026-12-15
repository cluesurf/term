import { randomInteger, randomNumber } from "./native/node/random"

export function number(): number {
  return randomNumber()
}

export function integer(low: number, high: number): number {
  return randomInteger(low, high)
}
