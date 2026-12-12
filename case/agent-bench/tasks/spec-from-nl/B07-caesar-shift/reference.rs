pub fn caesar_shift(message: &str, shift: i64) -> String {
    let offset = ((shift % 26) + 26) % 26;
    message
        .chars()
        .map(|symbol| {
            let unit = symbol as u32;
            if (97..=122).contains(&unit) {
                let shifted = 97 + (((unit as i64 - 97 + offset) % 26) as u32);
                char::from_u32(shifted).unwrap()
            } else {
                symbol
            }
        })
        .collect()
}
