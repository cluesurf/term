export type JobStatus = 'queued' | 'running' | 'finished'

export function statusLabel(status: JobStatus): string {
  switch (status) {
    case 'queued':
      return 'queued'
    case 'running':
      return 'running'
    case 'finished':
      return 'finished'
  }
}
