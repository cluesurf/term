#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct AccountPair {
    pub source: i64,
    pub target: i64,
}

pub fn transfer_funds(pair: AccountPair, amount: i64) -> AccountPair {
    if amount < 0 || pair.source < amount {
        pair
    } else {
        AccountPair {
            source: pair.source - amount,
            target: pair.target + amount,
        }
    }
}
