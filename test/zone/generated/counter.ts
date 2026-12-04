import { makeSignal, readSignal, writeSignal } from '@term/site/code/view/reactive'

export function counter() {
  const countSignal = makeSignal(0)
  const count = () => readSignal(countSignal)
  const setCount = (value) => writeSignal(countSignal, value)
  function onClick() {
    setCount(count() + 1)
  }
  return { count, onClick }
}
