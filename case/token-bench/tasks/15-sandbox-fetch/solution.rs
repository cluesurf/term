pub enum FetchOutcome {
    Ok(String),
    Failed(String),
}

pub fn fetch_allowed(allowed_origin: &str, target_url: &str) -> FetchOutcome {
    if !target_url.starts_with(allowed_origin) {
        return FetchOutcome::Failed(String::from("origin not allowed"));
    }
    match reqwest::blocking::get(target_url) {
        Ok(response) if response.status().is_success() => match response.text() {
            Ok(body) => FetchOutcome::Ok(body),
            Err(error) => FetchOutcome::Failed(error.to_string()),
        },
        Ok(response) => FetchOutcome::Failed(format!("status {}", response.status())),
        Err(error) => FetchOutcome::Failed(error.to_string()),
    }
}
