export type SwitchState = 'enabled' | 'disabled'

export function flipSwitch(current: SwitchState): SwitchState {
  return current === 'enabled' ? 'disabled' : 'enabled'
}

export function flipTimes(current: SwitchState, flips: number): SwitchState {
  let state = current
  for (let count = 0; count < flips; count += 1) {
    state = flipSwitch(state)
  }
  return state
}
