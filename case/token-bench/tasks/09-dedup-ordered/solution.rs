use std::collections::HashSet;

pub fn deduplicate_ordered(items: &[String]) -> Vec<String> {
    let mut seen: HashSet<&str> = HashSet::new();
    let mut unique: Vec<String> = Vec::new();
    for item in items {
        if seen.insert(item.as_str()) {
            unique.push(item.clone());
        }
    }
    unique
}
