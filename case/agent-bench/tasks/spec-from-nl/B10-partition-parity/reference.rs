#[derive(Debug, PartialEq, Eq)]
pub struct ParitySplit {
    pub evens: Vec<i64>,
    pub odds: Vec<i64>,
}

pub fn partition_parity(values: &[i64]) -> ParitySplit {
    let mut evens = Vec::new();
    let mut odds = Vec::new();
    for &item in values {
        if item % 2 == 0 {
            evens.push(item);
        } else {
            odds.push(item);
        }
    }
    ParitySplit { evens, odds }
}
