pub fn maximum_nesting_depth(source: &str) -> i64 {
    let mut depth = 0;
    let mut deepest = 0;
    let mut inside_string = false;
    let mut escaped = false;
    for symbol in source.chars() {
        if inside_string {
            if escaped {
                escaped = false;
            } else if symbol == '\\' {
                escaped = true;
            } else if symbol == '"' {
                inside_string = false;
            }
        } else if symbol == '"' {
            inside_string = true;
        } else if symbol == '{' || symbol == '[' {
            depth += 1;
            if depth > deepest {
                deepest = depth;
            }
        } else if (symbol == '}' || symbol == ']') && depth > 0 {
            depth -= 1;
        }
    }
    deepest
}
