fn symbol_value(symbol: char) -> i64 {
    match symbol {
        'I' => 1,
        'V' => 5,
        'X' => 10,
        'L' => 50,
        'C' => 100,
        'D' => 500,
        'M' => 1000,
        _ => 0,
    }
}

pub fn roman_to_number(numeral: &str) -> i64 {
    let chars: Vec<char> = numeral.chars().collect();
    let mut total = 0;
    for index in 0..chars.len() {
        let current = symbol_value(chars[index]);
        let following = if index + 1 < chars.len() {
            symbol_value(chars[index + 1])
        } else {
            0
        };
        if current < following {
            total -= current;
        } else {
            total += current;
        }
    }
    total
}
