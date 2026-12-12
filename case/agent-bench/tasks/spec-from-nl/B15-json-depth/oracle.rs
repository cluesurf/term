mod reference;
use reference::maximum_nesting_depth;

fn main() {
    assert_eq!(maximum_nesting_depth("42"), 0);
    assert_eq!(maximum_nesting_depth("{}"), 1);
    assert_eq!(maximum_nesting_depth(r#"{"a":[1,{"b":"[[{{"}]}"#), 3);
    assert_eq!(maximum_nesting_depth(r#"{"x":"escaped \"[[["}"#), 1);
    println!("PASS");
}
