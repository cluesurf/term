mod reference;
use reference::prefix_sums;

fn main() {
    assert_eq!(prefix_sums(&[]), Vec::<i64>::new());
    assert_eq!(prefix_sums(&[3, -1, 4, 2]), vec![3, 2, 6, 8]);
    println!("PASS");
}
