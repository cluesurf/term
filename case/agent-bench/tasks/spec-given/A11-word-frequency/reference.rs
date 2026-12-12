use std::collections::HashMap;

pub fn word_frequency(words: &[&str]) -> HashMap<String, i64> {
    let mut counts = HashMap::new();
    for &word in words {
        *counts.entry(word.to_string()).or_insert(0) += 1;
    }
    counts
}
