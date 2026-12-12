export interface MetricSample {
  latency: number
  weight: number
}

export function weightedAverageLatency(samples: readonly MetricSample[]): number {
  let weightedSum = 0
  let totalWeight = 0
  for (const sample of samples) {
    if (sample.latency >= 0 && sample.weight >= 0) {
      weightedSum += sample.latency * sample.weight
      totalWeight += sample.weight
    }
  }
  return totalWeight > 0 ? Math.trunc(weightedSum / totalWeight) : 0
}
