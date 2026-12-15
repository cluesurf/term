// Collection pipeline fusion benchmark (`map` -> `filter` -> `reduce`).
// Mirrors deck/benchmark/case/runtime/pipeline-fusion/term.term with idiomatic zero-allocation Rust iterators.

fn run(size: i64) -> String {
    let count = size.max(0) as usize;
    let mut items: Vec<i64> = Vec::with_capacity(count);

    for index in 0..size {
        items.push((index * 7 + 11) % 1000);
    }

    let first_total: i64 = items
        .iter()
        .map(|&item| item * 3 + 5)
        .filter(|&item| item > 1200)
        .fold(0i64, |accumulator, item| accumulator + item);

    let second_total: i64 = items
        .iter()
        .map(|&item| item * 2 + 17)
        .filter(|&item| item < 900)
        .fold(0i64, |accumulator, item| accumulator + item);

    format!("{}:{}", first_total, second_total)
}

fn main() {
    let size: i64 = std::env::args()
        .nth(1)
        .and_then(|value| value.parse().ok())
        .unwrap_or(500_000);
    println!("{}", run(size));
}
