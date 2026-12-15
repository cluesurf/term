// Deterministic integer and multi-field record sorting benchmark.
// Mirrors deck/benchmark/case/runtime/sorting/term.term with stable sorting and identical checksums.

const MODULUS: i64 = 1_000_000_007;
const LCG_MODULUS: i64 = 2_147_483_647;

#[derive(Clone, Copy)]
struct ItemRecord {
    identifier: i64,
    priority: i64,
    weight: i64,
    bucket: i64,
}

fn run(size: i64) -> String {
    let count = size.max(0) as usize;
    let mut seed: i64 = 104_729;
    let mut numbers: Vec<i64> = Vec::with_capacity(count);

    for _ in 0..count {
        seed = (seed * 48_271 + 12_345) % LCG_MODULUS;
        numbers.push(seed);
    }

    let mut sorted_numbers = numbers.clone();
    sorted_numbers.sort();

    let mut number_checksum: i64 = 0;
    let mut inversions: i64 = 0;
    let mut previous_number: i64 = -1;

    for (index, &current) in sorted_numbers.iter().enumerate() {
        if index > 0 && current < previous_number {
            inversions += 1;
        }
        previous_number = current;
        if index % 7 == 0 {
            number_checksum = (number_checksum * 131 + (current % MODULUS)) % MODULUS;
        }
    }

    let first_number = sorted_numbers.first().copied().unwrap_or(0);
    let last_number = sorted_numbers.last().copied().unwrap_or(0);

    let mut records: Vec<ItemRecord> = Vec::with_capacity(count);
    for index in 0..count {
        seed = (seed * 48_271 + 12_345) % LCG_MODULUS;
        let priority = seed % 1024;
        seed = (seed * 48_271 + 12_345) % LCG_MODULUS;
        let weight = seed % 10_000;
        let bucket = (index as i64) % 16;
        records.push(ItemRecord {
            identifier: index as i64,
            priority,
            weight,
            bucket,
        });
    }

    let mut sorted_records = records.clone();
    sorted_records.sort_by_key(|entry| entry.priority);

    let mut record_checksum: i64 = 0;
    let mut previous_priority: i64 = -1;

    for (index, entry) in sorted_records.iter().enumerate() {
        if index > 0 && entry.priority < previous_priority {
            inversions += 1;
        }
        previous_priority = entry.priority;
        let mix = entry.identifier * 17 + entry.priority * 31 + entry.weight + entry.bucket;
        record_checksum = (record_checksum * 131 + mix) % MODULUS;
    }

    format!(
        "{}:{}:{}:{}:{}",
        inversions, first_number, last_number, number_checksum, record_checksum
    )
}

fn main() {
    let size: i64 = std::env::args()
        .nth(1)
        .and_then(|value| value.parse().ok())
        .unwrap_or(25_000);
    println!("{}", run(size));
}
