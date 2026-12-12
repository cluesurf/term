export type Parcel = { kind: 'loaded'; weight: number } | { kind: 'empty' }

export function parcelWeight(item: Parcel): number {
  return item.kind === 'loaded' ? item.weight : 0
}
