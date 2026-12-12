pub struct OrderedPair {
    pub lower: i64,
    pub upper: i64,
}

pub fn order_pair(first: i64, second: i64) -> OrderedPair {
    if first <= second {
        OrderedPair { lower: first, upper: second }
    } else {
        OrderedPair { lower: second, upper: first }
    }
}

pub fn pair_span(first: i64, second: i64) -> i64 {
    let pair = order_pair(first, second);
    pair.upper - pair.lower
}
