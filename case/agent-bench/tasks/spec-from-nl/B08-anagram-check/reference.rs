use std::collections::HashMap;

pub fn are_anagrams(first: &str, second: &str) -> bool {
    if first.chars().count() != second.chars().count() {
        return false;
    }
    let mut counts: HashMap<char, i64> = HashMap::new();
    for letter in first.chars() {
        *counts.entry(letter).or_insert(0) += 1;
    }
    for letter in second.chars() {
        let entry = counts.entry(letter).or_insert(0);
        *entry -= 1;
        if *entry < 0 {
            return false;
        }
    }
    true
}
