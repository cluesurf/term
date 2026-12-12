export interface AccountPair {
  source: number
  target: number
}

export function transferFunds(pair: AccountPair, amount: number): AccountPair {
  if (amount < 0 || pair.source < amount) {
    return pair
  }
  return {
    source: pair.source - amount,
    target: pair.target + amount,
  }
}
