// Non-ASCII Unicode rune counting, sequential scanning, slicing, and case/search benchmark.
// Mirrors deck/benchmark/case/runtime/unicode-scan/term.term using Rust Unicode scalar values.

const MODULUS: i64 = 1_000_000_007;

fn build_multilingual_document(count: i64) -> String {
    let base_segment = "Café नमस्ते བཀྲ་ཤིས 日本語 Αλφα 𝄞🚀 ";
    let mut output = String::with_capacity((count.max(0) as usize) * (base_segment.len() + 8));

    for index in 0..count {
        output.push_str(base_segment);
        if index % 5 == 0 {
            output.push_str("ΩMEGA ");
        } else {
            output.push_str("delta ");
        }
    }

    output
}

fn count_search_matches(source: &str, byte_offsets: &[usize], pattern: &str) -> i64 {
    let step_runes = pattern.chars().count();
    let total_runes = byte_offsets.len().saturating_sub(1);
    let mut rune_position = 0usize;
    let mut total: i64 = 0;

    while rune_position < total_runes {
        let start_byte = byte_offsets[rune_position];
        match source[start_byte..].find(pattern) {
            None => return total,
            Some(relative_byte) => {
                let absolute_byte = start_byte + relative_byte;
                let found_rune = byte_offsets.binary_search(&absolute_byte).unwrap();
                total = (total + (found_rune as i64) + 1) % MODULUS;
                rune_position = found_rune + step_runes;
            }
        }
    }

    total
}

fn run(size: i64) -> String {
    let document = build_multilingual_document(size);
    let mut byte_offsets: Vec<usize> = Vec::with_capacity(document.len() + 1);
    let mut scan_hash: i64 = 0;
    let mut non_ascii_count: i64 = 0;
    let mut astral_count: i64 = 0;

    for (byte_index, ch) in document.char_indices() {
        byte_offsets.push(byte_index);
        let code = ch as i64;
        scan_hash = (scan_hash * 131 + code) % MODULUS;
        if code > 127 {
            non_ascii_count += 1;
        }
        if code > 65_535 {
            astral_count += 1;
        }
    }
    byte_offsets.push(document.len());

    let total_runes = byte_offsets.len() - 1;
    let mut slice_hash: i64 = 0;
    let mut slice_position = 0usize;

    while slice_position + 24 <= total_runes {
        let piece = &document[byte_offsets[slice_position]..byte_offsets[slice_position + 24]];
        let lowered = piece.to_lowercase();
        let uppered = piece.to_uppercase();
        let first_lower = lowered.chars().next().unwrap() as i64;
        let first_upper = uppered.chars().next().unwrap() as i64;
        let piece_runes = (lowered.chars().count() + uppered.chars().count()) as i64;
        let combined = first_lower + first_upper + piece_runes;
        slice_hash = (slice_hash * 131 + combined) % MODULUS;
        slice_position += 64;
    }

    let devanagari_sum = count_search_matches(&document, &byte_offsets, "नमस्ते");
    let astral_sum = count_search_matches(&document, &byte_offsets, "𝄞🚀");
    let omega_sum = count_search_matches(&document, &byte_offsets, "ΩMEGA");
    let search_sum = (devanagari_sum + astral_sum + omega_sum) % MODULUS;

    format!(
        "{}:{}:{}:{}:{}:{}",
        total_runes, non_ascii_count, astral_count, scan_hash, slice_hash, search_sum
    )
}

fn main() {
    let size: i64 = std::env::args()
        .nth(1)
        .and_then(|value| value.parse().ok())
        .unwrap_or(800);
    println!("{}", run(size));
}
