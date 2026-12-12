pub fn is_balanced_brackets(source: &str) -> bool {
    let mut stack = Vec::new();
    for symbol in source.chars() {
        match symbol {
            '(' | '[' | '{' => stack.push(symbol),
            ')' => {
                if stack.pop() != Some('(') {
                    return false;
                }
            }
            ']' => {
                if stack.pop() != Some('[') {
                    return false;
                }
            }
            '}' => {
                if stack.pop() != Some('{') {
                    return false;
                }
            }
            _ => {}
        }
    }
    stack.is_empty()
}
