mod reference;
use reference::count_cache_misses;

fn main() {
    assert_eq!(count_cache_misses(2, &[1, 2, 1, 3, 2, 4]), 5);
    assert_eq!(count_cache_misses(3, &[1, 2, 3, 1, 2, 3]), 3);
    assert_eq!(count_cache_misses(0, &[1, 1, 1]), 3);
    assert_eq!(count_cache_misses(2, &[1, 2, 1, 3, 1, 2]), 4);
    println!("PASS");
}
