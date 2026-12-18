mod random {
    use ::rand::Rng;

    pub fn number() -> f64 {
        if crate::term_deterministic::is_enabled() {
            return crate::term_deterministic::random_number();
        }
        ::rand::thread_rng().gen::<f64>()
    }

    pub fn integer(low: i64, high: i64) -> i64 {
        if crate::term_deterministic::is_enabled() {
            return crate::term_deterministic::random_integer(low, high);
        }
        ::rand::thread_rng().gen_range(low..=high)
    }
}
