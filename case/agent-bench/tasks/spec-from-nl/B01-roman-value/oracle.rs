mod reference;
use reference::roman_to_number;

fn main() {
    assert_eq!(roman_to_number(""), 0);
    assert_eq!(roman_to_number("III"), 3);
    assert_eq!(roman_to_number("IV"), 4);
    assert_eq!(roman_to_number("LVIII"), 58);
    assert_eq!(roman_to_number("MCMXCIV"), 1994);
    assert_eq!(roman_to_number("MMXXVI"), 2026);
    println!("PASS");
}
