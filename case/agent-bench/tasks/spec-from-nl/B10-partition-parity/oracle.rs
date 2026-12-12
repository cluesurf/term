mod reference;
use reference::{partition_parity, ParitySplit};

fn main() {
    assert_eq!(
        partition_parity(&[5, 2, -3, 0, 8, 1]),
        ParitySplit { evens: vec![2, 0, 8], odds: vec![5, -3, 1] }
    );
    assert_eq!(partition_parity(&[]), ParitySplit { evens: vec![], odds: vec![] });
    println!("PASS");
}
