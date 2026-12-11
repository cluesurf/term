use std::collections::HashMap;

pub fn default_limits() -> HashMap<String, i64> {
    HashMap::from([("limit".to_string(), 20), ("retries".to_string(), 3)])
}
