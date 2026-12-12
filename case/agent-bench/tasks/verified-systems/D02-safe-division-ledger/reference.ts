export interface ShareSplit {
  perMember: number
  leftover: number
}

export function allocateShares(total: number, members: number): ShareSplit {
  if (total < 0 || members <= 0) {
    throw new RangeError('invalid share inputs')
  }
  return {
    perMember: Math.trunc(total / members),
    leftover: total % members,
  }
}
