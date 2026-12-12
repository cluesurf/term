pub fn first_label(labels: &[&str]) -> String {
    labels.first().copied().unwrap_or("none").to_string()
}
