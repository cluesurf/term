mod reference;
use reference::matrix_trace;

fn main() {
    let matrix = vec![vec![1, 2, 3], vec![4, 5, 6], vec![7, 8, 9]];
    assert_eq!(matrix_trace(&matrix), 15);
    assert_eq!(matrix_trace(&[]), 0);
    assert_eq!(matrix_trace(&[vec![42]]), 42);
    println!("PASS");
}
