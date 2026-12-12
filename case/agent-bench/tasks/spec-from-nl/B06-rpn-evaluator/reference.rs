#[derive(Debug, PartialEq, Eq)]
pub enum PostfixResult {
    Ok(i64),
    Failed(String),
}

pub fn evaluate_postfix(tokens: &[&str]) -> PostfixResult {
    let mut stack: Vec<i64> = Vec::new();
    for &token in tokens {
        match token {
            "+" | "-" | "*" | "/" => {
                if stack.len() < 2 {
                    return PostfixResult::Failed("stack underflow".to_string());
                }
                let right = stack.pop().unwrap();
                let left = stack.pop().unwrap();
                let value = match token {
                    "+" => left + right,
                    "-" => left - right,
                    "*" => left * right,
                    "/" => {
                        if right == 0 {
                            return PostfixResult::Failed("division by zero".to_string());
                        }
                        left / right
                    }
                    _ => unreachable!(),
                };
                stack.push(value);
            }
            _ => match token.parse::<i64>() {
                Ok(number) => stack.push(number),
                Err(_) => return PostfixResult::Failed("invalid integer".to_string()),
            },
        }
    }
    if stack.len() != 1 {
        return PostfixResult::Failed("invalid stack depth".to_string());
    }
    PostfixResult::Ok(stack[0])
}
