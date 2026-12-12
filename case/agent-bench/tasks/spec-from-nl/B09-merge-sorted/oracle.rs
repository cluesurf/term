mod reference;
use reference::merge_sorted;

fn main() {
    assert_eq!(merge_sorted(&[1, 4, 6], &[2, 4, 7, 9]), vec![1, 2, 4, 4, 6, 7, 9]);
    assert_eq!(merge_sorted(&[], &[3, 5]), vec![3, 5]);
    assert_eq!(merge_sorted(&[1], &[]), vec![1]);
    println!("PASS");
}
