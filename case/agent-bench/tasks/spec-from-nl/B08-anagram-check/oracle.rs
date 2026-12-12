mod reference;
use reference::are_anagrams;

fn main() {
    assert!(are_anagrams("listen", "silent"));
    assert!(!are_anagrams("aab", "abb"));
    assert!(!are_anagrams("abc", "ab"));
    assert!(are_anagrams("", ""));
    println!("PASS");
}
