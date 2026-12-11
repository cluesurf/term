export type WorkerState = 'idle' | 'running' | 'paused' | 'stopped'
export type WorkerEvent = 'start' | 'pause' | 'resume' | 'stop'

export function nextState(current: WorkerState, event: WorkerEvent): WorkerState {
  if (current === 'stopped') return 'stopped'
  if (event === 'stop') return 'stopped'
  if (current === 'idle' && event === 'start') return 'running'
  if (current === 'running' && event === 'pause') return 'paused'
  if (current === 'paused' && event === 'resume') return 'running'
  return current
}
