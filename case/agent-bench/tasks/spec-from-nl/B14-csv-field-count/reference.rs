pub fn count_csv_fields(line: &str) -> i64 {
    let chars: Vec<char> = line.chars().collect();
    if chars.is_empty() {
        return 0;
    }
    let mut fields = 1;
    let mut inside_quotes = false;
    let mut index = 0;
    while index < chars.len() {
        let symbol = chars[index];
        if symbol == '"' {
            if inside_quotes && index + 1 < chars.len() && chars[index + 1] == '"' {
                index += 1;
            } else {
                inside_quotes = !inside_quotes;
            }
        } else if symbol == ',' && !inside_quotes {
            fields += 1;
        }
        index += 1;
    }
    fields
}
