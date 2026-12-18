// Rune (Unicode code point) predicates and case mapping over Rust's standard
// char tables. Reached only through the public rune API.
mod rune {
    fn from_code(code: i64) -> Option<char> {
        u32::try_from(code).ok().and_then(char::from_u32)
    }

    pub fn is_letter(code: i64) -> bool {
        from_code(code).map_or(false, |character| character.is_alphabetic())
    }

    pub fn is_number(code: i64) -> bool {
        from_code(code).map_or(false, |character| character.is_numeric())
    }

    pub fn is_whitespace(code: i64) -> bool {
        from_code(code).map_or(false, |character| character.is_whitespace())
    }

    pub fn is_uppercase(code: i64) -> bool {
        from_code(code).map_or(false, |character| character.is_uppercase())
    }

    pub fn is_lowercase(code: i64) -> bool {
        from_code(code).map_or(false, |character| character.is_lowercase())
    }

    pub fn is_alphanumeric(code: i64) -> bool {
        from_code(code).map_or(false, |character| character.is_alphanumeric())
    }

    pub fn is_control(code: i64) -> bool {
        from_code(code).map_or(false, |character| character.is_control())
    }

    pub fn to_uppercase(code: i64) -> i64 {
        from_code(code)
            .and_then(|character| character.to_uppercase().next())
            .map_or(code, |character| character as i64)
    }

    pub fn to_lowercase(code: i64) -> i64 {
        from_code(code)
            .and_then(|character| character.to_lowercase().next())
            .map_or(code, |character| character as i64)
    }
}
