export type LightPhase = 'red' | 'green' | 'yellow'
export type LightEvent = 'advance' | 'emergency'

export function nextPhase(current: LightPhase, signal: LightEvent): LightPhase {
  if (signal === 'emergency') {
    return 'red'
  }
  switch (current) {
    case 'red':
      return 'green'
    case 'green':
      return 'yellow'
    case 'yellow':
      return 'red'
  }
}
