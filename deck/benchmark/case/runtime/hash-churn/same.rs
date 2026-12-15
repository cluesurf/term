// Hash map insert, lookup, update, delete, and value-iteration churn benchmark.
// Mirrors deck/benchmark/case/runtime/hash-churn/term.term with identical order-independent checksums.

use std::collections::HashMap;

const MODULUS: i64 = 1_000_000_007;
const VALUE_MODULUS: i64 = 1_000_003;

fn run(size: i64) -> String {
    let mut table: HashMap<String, i64> = HashMap::new();

    for index in 0..size {
        let key = format!("k-{}", index);
        let initial = (index * 73 + 19) % VALUE_MODULUS;
        table.insert(key, initial);
    }

    let mut lookup_sum: i64 = 0;
    let mut hit_count: i64 = 0;

    if size > 0 {
        for step in 0..size {
            let target = (step * 7919) % size;
            let key = format!("k-{}", target);
            if let Some(&value) = table.get(&key) {
                lookup_sum = (lookup_sum + value) % MODULUS;
                hit_count += 1;
                let updated = (value + step + 1) % VALUE_MODULUS;
                table.insert(key, updated);
            }
        }
    }

    let mut removed_count: i64 = 0;
    for index in 0..size {
        if index % 3 == 0 {
            let key = format!("k-{}", index);
            if table.remove(&key).is_some() {
                removed_count += 1;
            }
        }
    }

    let mut insert_index: i64 = 0;
    while insert_index * 4 < size {
        let key = format!("r-{}", insert_index);
        let fresh_value = (insert_index * 97 + 41) % VALUE_MODULUS;
        table.insert(key, fresh_value);
        insert_index += 1;
    }

    let mut remaining_count: i64 = 0;
    let mut value_sum: i64 = 0;
    let mut square_sum: i64 = 0;

    for &value in table.values() {
        remaining_count += 1;
        value_sum = (value_sum + value) % MODULUS;
        let squared = (value * value) % MODULUS;
        square_sum = (square_sum + squared) % MODULUS;
    }

    format!(
        "{}:{}:{}:{}:{}:{}",
        remaining_count, hit_count, removed_count, lookup_sum, value_sum, square_sum
    )
}

fn main() {
    let size: i64 = std::env::args()
        .nth(1)
        .and_then(|value| value.parse().ok())
        .unwrap_or(40_000);
    println!("{}", run(size));
}
