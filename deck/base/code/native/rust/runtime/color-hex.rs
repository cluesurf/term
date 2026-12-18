// Hexadecimal RGB color formatting over Rust. Reached only through the public
// color/hex API.
mod color_hex {
    pub fn rgb_to_hex(red: i64, green: i64, blue: i64) -> String {
        format!("#{:02x}{:02x}{:02x}", red, green, blue)
    }
}
