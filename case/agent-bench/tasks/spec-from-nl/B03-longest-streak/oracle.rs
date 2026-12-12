mod reference;
use reference::longest_rising_streak;

fn main() {
    assert_eq!(longest_rising_streak(&[]), 0);
    assert_eq!(longest_rising_streak(&[9]), 1);
    assert_eq!(longest_rising_streak(&[1, 3, 5, 4, 7]), 3);
    assert_eq!(longest_rising_streak(&[2, 2, 2, 2]), 1);
    assert_eq!(longest_rising_streak(&[5, 1, 2, 3, 4, 2]), 4);
    println!("PASS");
}
