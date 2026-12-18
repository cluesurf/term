// Atomic integer runtime over std AtomicI64, shared through an Arc so the Clone-derived seed struct can hold it. Reached
// only through the public atomic API.
mod atomic {
    use std::sync::atomic::{AtomicI64, Ordering};
    use std::sync::Arc;

    pub fn make(initial: i64) -> Arc<AtomicI64> {
        Arc::new(AtomicI64::new(initial))
    }

    pub fn load(cell: Arc<AtomicI64>) -> i64 {
        cell.load(Ordering::SeqCst)
    }

    pub fn store(cell: Arc<AtomicI64>, value: i64) {
        cell.store(value, Ordering::SeqCst);
    }

    pub fn increase(cell: Arc<AtomicI64>, delta: i64) -> i64 {
        loop {
            let current = cell.load(Ordering::SeqCst);
            let next = current
                .checked_add(delta)
                .expect("excess: atomic number past i64");
            if cell
                .compare_exchange(current, next, Ordering::SeqCst, Ordering::SeqCst)
                .is_ok()
            {
                return next;
            }
        }
    }

    pub fn swap(cell: Arc<AtomicI64>, value: i64) -> i64 {
        cell.swap(value, Ordering::SeqCst)
    }

    pub fn cas(cell: Arc<AtomicI64>, expected: i64, desired: i64) -> i64 {
        match cell.compare_exchange(expected, desired, Ordering::SeqCst, Ordering::SeqCst) {
            Ok(previous) => previous,
            Err(actual) => actual,
        }
    }

    pub fn make_i64<S: AsRef<str>>(initial: S) -> Arc<AtomicI64> {
        let parsed = initial
            .as_ref()
            .parse::<i64>()
            .expect("defect: invalid 64-bit integer");
        make(parsed)
    }

    pub fn load_i64(cell: Arc<AtomicI64>) -> String {
        load(cell).to_string()
    }

    pub fn store_i64<S: AsRef<str>>(cell: Arc<AtomicI64>, value: S) {
        let parsed = value
            .as_ref()
            .parse::<i64>()
            .expect("defect: invalid 64-bit integer");
        store(cell, parsed);
    }

    pub fn increase_i64<S: AsRef<str>>(cell: Arc<AtomicI64>, delta: S) -> String {
        let step = delta
            .as_ref()
            .parse::<i64>()
            .expect("defect: invalid 64-bit integer");
        increase(cell, step).to_string()
    }
}
