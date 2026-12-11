use std::collections::HashSet;

pub fn deduplicate_ordered(items: &[&str]) -> Vec<String> {
    let mut seen = HashSet::new();
    let mut output = Vec::new();
    for &item in items {
        if seen.insert(item) {
            output.push(item.to_string());
        }
    }
    output
}
