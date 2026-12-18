mod fmath {
    pub fn sqrt(v: f64) -> f64 { v.sqrt() }
    pub fn floor(v: f64) -> f64 { v.floor() }
    pub fn ceil(v: f64) -> f64 { v.ceil() }
    pub fn round(v: f64) -> f64 { v.round() }
    pub fn pow(base: f64, exponent: f64) -> f64 { base.powf(exponent) }
    pub fn abs(v: f64) -> f64 { v.abs() }
    pub fn sin(v: f64) -> f64 { v.sin() }
    pub fn cos(v: f64) -> f64 { v.cos() }
    pub fn tan(v: f64) -> f64 { v.tan() }
    pub fn asin(v: f64) -> f64 { v.asin() }
    pub fn acos(v: f64) -> f64 { v.acos() }
    pub fn atan(v: f64) -> f64 { v.atan() }
    pub fn atan2(y: f64, x: f64) -> f64 { y.atan2(x) }
    pub fn to_decimal(v: i64) -> f64 { v as f64 }
    pub fn to_number(v: f64) -> i64 { v as i64 }
    pub fn exp(v: f64) -> f64 { v.exp() }
    pub fn log(v: f64) -> f64 { v.ln() }
    pub fn log2(v: f64) -> f64 { v.log2() }
    pub fn log10(v: f64) -> f64 { v.log10() }
    pub fn sinh(v: f64) -> f64 { v.sinh() }
    pub fn cosh(v: f64) -> f64 { v.cosh() }
    pub fn tanh(v: f64) -> f64 { v.tanh() }
    pub fn trunc(v: f64) -> f64 { v.trunc() }
    pub fn is_nan(v: f64) -> bool { v.is_nan() }
    pub fn is_infinite(v: f64) -> bool { v.is_infinite() }
    pub fn is_finite(v: f64) -> bool { v.is_finite() }
    pub fn hypot(x: f64, y: f64) -> f64 { x.hypot(y) }
}
