use std::future::Future;

pub async fn fetch_double(value: i64) -> i64 {
    value * 2
}

pub async fn apply_and_add<F, Fut>(transform: F, value: i64) -> i64
where
    F: FnOnce(i64) -> Fut,
    Fut: Future<Output = i64>,
{
    let transformed = transform(value).await;
    transformed + 1
}

pub async fn compute_total(base_value: i64) -> i64 {
    apply_and_add(fetch_double, base_value).await
}
