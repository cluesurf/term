pub enum Natural {
    Zero,
    Successor(Box<Natural>),
}

pub fn natural_add(first: Natural, second: Natural) -> Natural {
    match first {
        Natural::Zero => second,
        Natural::Successor(prior) => Natural::Successor(Box::new(natural_add(*prior, second))),
    }
}

pub fn number_to_natural(count: i64) -> Natural {
    if count <= 0 {
        Natural::Zero
    } else {
        Natural::Successor(Box::new(number_to_natural(count - 1)))
    }
}

pub fn natural_to_number(value: &Natural) -> i64 {
    match value {
        Natural::Zero => 0,
        Natural::Successor(prior) => 1 + natural_to_number(prior),
    }
}

pub fn sum_via_naturals(first: i64, second: i64) -> i64 {
    natural_to_number(&natural_add(number_to_natural(first), number_to_natural(second)))
}
