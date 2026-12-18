// Browser random runtime over the host Math global. Not for secrets:
// `cryptography/random` is the secure source. Reached only through the public
// random API.
const random = {
  number: (): number => Math.random(),

  integer: (low: number, high: number): number => {
    const span = high - low + 1
    return low + Math.floor(Math.random() * span)
  },
}
