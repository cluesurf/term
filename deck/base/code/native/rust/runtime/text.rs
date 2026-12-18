// Runtime text helpers for Rust. Reached only through the public text API.
mod text {
    pub fn code_point_count<S: AsRef<str>>(input: S) -> i64 {
        input.as_ref().chars().count() as i64
    }
}
