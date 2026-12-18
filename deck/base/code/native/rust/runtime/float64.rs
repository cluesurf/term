// IEEE 754 64-bit and 32-bit big-endian float byte codecs and single-precision exactness check over Rust.
mod float64 {
    pub fn to_bytes(value: f64) -> Vec<u8> {
        value.to_be_bytes().to_vec()
    }

    pub fn from_bytes(value: impl AsRef<[u8]>) -> f64 {
        let slice = value.as_ref();
        let array: [u8; 8] = slice[0..8]
            .try_into()
            .expect("float64::from_bytes requires at least 8 bytes");
        f64::from_be_bytes(array)
    }

    pub fn to_single_bytes(value: f64) -> Vec<u8> {
        (value as f32).to_be_bytes().to_vec()
    }

    pub fn from_single_bytes(value: impl AsRef<[u8]>) -> f64 {
        let slice = value.as_ref();
        let array: [u8; 4] = slice[0..4]
            .try_into()
            .expect("float64::from_single_bytes requires at least 4 bytes");
        f32::from_be_bytes(array) as f64
    }

    pub fn fits_single(value: f64) -> bool {
        ((value as f32) as f64) == value
    }
}
