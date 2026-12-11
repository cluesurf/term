mod reference;
use reference::{evaluate_postfix, PostfixResult};

fn main() {
    assert_eq!(evaluate_postfix(&["2", "3", "+", "4", "*"]), PostfixResult::Ok(20));
    assert_eq!(
        evaluate_postfix(&["10", "6", "9", "3", "+", "-11", "*", "/", "*", "17", "+", "5", "+"]),
        PostfixResult::Ok(22)
    );
    assert!(matches!(evaluate_postfix(&["4", "0", "/"]), PostfixResult::Failed(_)));
    assert!(matches!(evaluate_postfix(&["1", "+"]), PostfixResult::Failed(_)));
    assert!(matches!(evaluate_postfix(&["1", "2"]), PostfixResult::Failed(_)));
    println!("PASS");
}
