mod reference;
use reference::caesar_shift;

fn main() {
    assert_eq!(caesar_shift("abc", 3), "def");
    assert_eq!(caesar_shift("xyz", 3), "abc");
    assert_eq!(caesar_shift("def", -3), "abc");
    assert_eq!(caesar_shift("Hello, world 42!", 13), "Hryyb, jbeyq 42!");
    println!("PASS");
}
