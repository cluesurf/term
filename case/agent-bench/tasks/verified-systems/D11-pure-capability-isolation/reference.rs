pub struct MetricSample {
    pub latency: i64,
    pub weight: i64,
}

pub fn weighted_average_latency(samples: &[MetricSample]) -> i64 {
    let mut weighted_sum = 0;
    let mut total_weight = 0;
    for sample in samples {
        if sample.latency >= 0 && sample.weight >= 0 {
            weighted_sum += sample.latency * sample.weight;
            total_weight += sample.weight;
        }
    }
    if total_weight > 0 { weighted_sum / total_weight } else { 0 }
}
