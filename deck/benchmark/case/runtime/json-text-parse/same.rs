// Structured JSON document generation, recursive-descent parsing, and field aggregation.
// Mirrors deck/benchmark/case/runtime/json-text-parse/term.term with identical algorithmic work
// and deterministic checksum output.

use std::fmt::Write as _;

const MODULUS: i64 = 1_000_000_007;

struct ParserState<'a> {
    bytes: &'a [u8],
    position: usize,
    object_count: i64,
    field_count: i64,
    true_count: i64,
}

fn build_json_document(count: i64) -> String {
    let mut output = String::with_capacity((count.max(0) as usize) * 128 + 2);
    output.push('[');

    for index in 0..count {
        if index > 0 {
            output.push(',');
        }

        let score = (index * 37 + 13) % 1000;
        let weight = (index * 19 + 7) % 500;
        let flag_first = (index * 3 + 1) % 97;
        let flag_second = (index * 5 + 2) % 89;
        let flag_third = (index * 7 + 3) % 83;
        let tag_first = index % 17;
        let tag_second = index % 11;
        let active = if index % 3 != 0 { "true" } else { "false" };

        let _ = write!(
            output,
            "{{\"id\":{},\"tag\":\"item-{}\\\"q\\\\{}\",\"active\":{},\"metrics\":{{\"score\":{},\"weight\":{},\"flags\":[{},{},{}]}}}}",
            index, tag_first, tag_second, active, score, weight, flag_first, flag_second, flag_third
        );
    }

    output.push(']');
    output
}

fn skip_whitespace(state: &mut ParserState<'_>) {
    while state.position < state.bytes.len() {
        match state.bytes[state.position] {
            b' ' | b'\n' | b'\r' | b'\t' => state.position += 1,
            _ => return,
        }
    }
}

fn parse_string_hash(state: &mut ParserState<'_>) -> i64 {
    state.position += 1;
    let mut hash: i64 = 0;
    let mut length: i64 = 0;

    while state.position < state.bytes.len() {
        let code = state.bytes[state.position];
        state.position += 1;

        if code == b'"' {
            return (length * 1009 + hash) % MODULUS;
        }

        if code == b'\\' {
            if state.position < state.bytes.len() {
                let escaped = state.bytes[state.position] as i64;
                state.position += 1;
                hash = (hash * 31 + escaped) % MODULUS;
                length += 1;
            }
        } else {
            hash = (hash * 31 + (code as i64)) % MODULUS;
            length += 1;
        }
    }

    (length * 1009 + hash) % MODULUS
}

fn parse_integer(state: &mut ParserState<'_>) -> i64 {
    let mut sign: i64 = 1;
    if state.position < state.bytes.len() && state.bytes[state.position] == b'-' {
        sign = -1;
        state.position += 1;
    }

    let mut value: i64 = 0;
    while state.position < state.bytes.len() {
        let code = state.bytes[state.position];
        if code.is_ascii_digit() {
            value = value * 10 + ((code - b'0') as i64);
            state.position += 1;
        } else {
            return sign * value;
        }
    }

    sign * value
}

fn parse_value(state: &mut ParserState<'_>) -> i64 {
    skip_whitespace(state);
    if state.position >= state.bytes.len() {
        return 0;
    }

    match state.bytes[state.position] {
        b'{' => {
            state.position += 1;
            state.object_count += 1;
            let mut aggregate: i64 = 17;
            skip_whitespace(state);

            if state.position < state.bytes.len() && state.bytes[state.position] == b'}' {
                state.position += 1;
                return aggregate;
            }

            while state.position < state.bytes.len() {
                skip_whitespace(state);
                let key_hash = parse_string_hash(state);
                skip_whitespace(state);
                state.position += 1;
                let value_hash = parse_value(state);
                state.field_count += 1;
                let entry_hash = (key_hash + value_hash) % MODULUS;
                aggregate = (aggregate * 131 + entry_hash) % MODULUS;
                skip_whitespace(state);

                if state.position < state.bytes.len() {
                    let separator = state.bytes[state.position];
                    state.position += 1;
                    if separator == b'}' {
                        return aggregate;
                    }
                } else {
                    return aggregate;
                }
            }

            aggregate
        }
        b'[' => {
            state.position += 1;
            let mut aggregate: i64 = 29;
            skip_whitespace(state);

            if state.position < state.bytes.len() && state.bytes[state.position] == b']' {
                state.position += 1;
                return aggregate;
            }

            while state.position < state.bytes.len() {
                let element_hash = parse_value(state);
                aggregate = (aggregate * 131 + element_hash) % MODULUS;
                skip_whitespace(state);

                if state.position < state.bytes.len() {
                    let separator = state.bytes[state.position];
                    state.position += 1;
                    if separator == b']' {
                        return aggregate;
                    }
                } else {
                    return aggregate;
                }
            }

            aggregate
        }
        b'"' => parse_string_hash(state),
        b't' => {
            state.position += 4;
            state.true_count += 1;
            1
        }
        b'f' => {
            state.position += 5;
            0
        }
        _ => parse_integer(state),
    }
}

fn run(size: i64) -> String {
    let document = build_json_document(size);
    let mut state = ParserState {
        bytes: document.as_bytes(),
        position: 0,
        object_count: 0,
        field_count: 0,
        true_count: 0,
    };

    let root_hash = parse_value(&mut state);
    format!(
        "{}:{}:{}:{}",
        state.object_count, state.field_count, state.true_count, root_hash
    )
}

fn main() {
    let size: i64 = std::env::args()
        .nth(1)
        .and_then(|value| value.parse().ok())
        .unwrap_or(1500);
    println!("{}", run(size));
}
