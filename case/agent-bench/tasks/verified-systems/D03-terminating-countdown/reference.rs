pub fn triangular_sum(limit: i64) -> i64 {
    if limit == 0 {
        0
    } else {
        limit + triangular_sum(limit - 1)
    }
}

pub fn power_of_two_steps(exponent: i64) -> i64 {
    if exponent == 0 {
        1
    } else {
        2 * power_of_two_steps(exponent - 1)
    }
}

pub fn combined_metric(limit: i64) -> i64 {
    triangular_sum(limit) + power_of_two_steps(limit)
}
