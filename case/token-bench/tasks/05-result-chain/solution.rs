pub enum Outcome {
    Ok(i64),
    Failed(String),
}

pub fn require_positive(value: i64) -> Outcome {
    if value > 0 {
        Outcome::Ok(value)
    } else {
        Outcome::Failed(String::from("must be positive"))
    }
}

pub fn scale_outcome(input: Outcome, factor: i64) -> Outcome {
    match input {
        Outcome::Ok(value) => Outcome::Ok(value * factor),
        Outcome::Failed(reason) => Outcome::Failed(reason),
    }
}

pub fn divide_outcome(input: Outcome, divisor: i64) -> Outcome {
    match input {
        Outcome::Ok(value) if divisor > 0 => Outcome::Ok(value / divisor),
        Outcome::Ok(_) => Outcome::Failed(String::from("invalid divisor")),
        Outcome::Failed(reason) => Outcome::Failed(reason),
    }
}
