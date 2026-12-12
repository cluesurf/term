const CODE: i64 = 21;

pub fn format_code(factor: i64) -> String {
    let doubled = CODE * factor;
    format!("status-{}", doubled)
}
