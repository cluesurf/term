pub enum Outcome {
    Ok(i64),
    Failed(String),
}

pub fn divide_outcome(numerator: i64, denominator: i64) -> Outcome {
    if denominator == 0 {
        Outcome::Failed("division by zero".to_string())
    } else {
        Outcome::Ok(numerator / denominator)
    }
}

pub fn double_outcome(current: Outcome) -> Outcome {
    match current {
        Outcome::Ok(value) => Outcome::Ok(value * 2),
        Outcome::Failed(reason) => Outcome::Failed(reason),
    }
}

pub fn unwrap_or_default(current: Outcome, fallback: i64) -> i64 {
    match current {
        Outcome::Ok(value) => value,
        Outcome::Failed(_) => fallback,
    }
}
