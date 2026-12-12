pub enum Parcel {
    Loaded(i64),
    Empty,
}

pub fn parcel_weight(item: &Parcel) -> i64 {
    match item {
        Parcel::Loaded(weight) => *weight,
        Parcel::Empty => 0,
    }
}
