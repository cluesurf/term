use std::collections::HashMap;

pub fn header_count(headers: &HashMap<String, i64>) -> i64 {
    headers.len() as i64
}
