// Producer/consumer message-passing benchmark across unbounded and bounded channels.
// Mirrors deck/benchmark/case/runtime/channel-throughput/term.term using std::sync::mpsc channels.

use std::sync::mpsc;
use std::thread;

const MODULUS: i64 = 1_000_000_007;
const VALUE_MODULUS: i64 = 1_000_003;

fn run(size: i64) -> String {
    let (unbounded_sender, unbounded_receiver) = mpsc::channel::<i64>();
    let unbounded_producer = thread::spawn(move || -> i64 {
        for index in 0..size {
            let payload = (index * 17 + 3) % VALUE_MODULUS;
            unbounded_sender.send(payload).unwrap();
        }
        drop(unbounded_sender);
        size
    });

    let mut unbounded_count: i64 = 0;
    let mut unbounded_hash: i64 = 0;
    while let Ok(value) = unbounded_receiver.recv() {
        unbounded_count += 1;
        unbounded_hash = (unbounded_hash * 131 + value) % MODULUS;
    }
    let unbounded_sent = unbounded_producer.join().unwrap();

    let (bounded_sender, bounded_receiver) = mpsc::sync_channel::<i64>(64);
    let bounded_producer = thread::spawn(move || -> i64 {
        for index in 0..size {
            let payload = (index * 29 + 11) % VALUE_MODULUS;
            bounded_sender.send(payload).unwrap();
        }
        drop(bounded_sender);
        size
    });

    let mut bounded_count: i64 = 0;
    let mut bounded_hash: i64 = 0;
    while let Ok(value) = bounded_receiver.recv() {
        bounded_count += 1;
        bounded_hash = (bounded_hash * 131 + value) % MODULUS;
    }
    let bounded_sent = bounded_producer.join().unwrap();

    let total_sent = unbounded_sent + bounded_sent;
    format!(
        "{}:{}:{}:{}:{}",
        total_sent, unbounded_count, unbounded_hash, bounded_count, bounded_hash
    )
}

fn main() {
    let size: i64 = std::env::args()
        .nth(1)
        .and_then(|value| value.parse().ok())
        .unwrap_or(20_000);
    println!("{}", run(size));
}
