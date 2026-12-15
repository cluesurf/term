mod json {
    // A JSON value is a boxed dynamic like any other (decision term/compiler/011). A text, number, boolean or null is the
    // Term value itself in the box, an array or object is the serde_json::Value in the box, read through these accessors.
    // An array or object this module makes or parses is held in a RefCell, so set-field and push-item change the value
    // they are handed and answer it, as node's binding does: a call whose answer is dropped still changes the
    // container (item 1790; the copy it made before left a statement's container empty, T-1768). A field read out of a
    // container is a copy of it, so a change to that read does not reach the container it came from.
    //
    // Read, shape and stringify accessors borrow the RefCell directly without cloning the container, so walking or
    // serializing a large document stays linear instead of cloning the full tree on every call.
    use serde_json::Value;
    use std::any::Any;
    use std::cell::RefCell;
    use std::fmt::Write as _;
    use std::rc::Rc;
    type Boxed = Rc<dyn Any>;
    struct ParseMiss;
    fn unwrap_any(mut v: &dyn Any) -> &dyn Any {
        while let Some(inner) = v.downcast_ref::<Boxed>() {
            v = inner.as_ref();
        }
        v
    }
    fn boxed(value: Value) -> Boxed {
        match value {
            Value::Null => Rc::new(()),
            Value::Bool(b) => Rc::new(b),
            Value::String(s) => Rc::new(s),
            Value::Number(n) => match n.as_i64() {
                Some(i) => Rc::new(i),
                None => Rc::new(n.as_f64().unwrap_or(0.0)),
            },
            other => Rc::new(RefCell::new(other)),
        }
    }
    fn boxed_ref(value: &Value) -> Boxed {
        match value {
            Value::Null => Rc::new(()),
            Value::Bool(b) => Rc::new(*b),
            Value::String(s) => Rc::new(s.clone()),
            Value::Number(n) => match n.as_i64() {
                Some(i) => Rc::new(i),
                None => Rc::new(n.as_f64().unwrap_or(0.0)),
            },
            other => Rc::new(RefCell::new(other.clone())),
        }
    }
    // a whole float writes as a whole number, as it does on TypeScript. Negative zero stays a float, so a read keeps its sign
    fn number_value(n: f64) -> Value {
        if n == 0.0 && n.is_sign_negative() { return Value::from(n) }
        if n.fract() == 0.0 && n.abs() < 9007199254740992.0 { return Value::from(n as i64) }
        Value::from(n)
    }
    fn write_json_str(s: &str, out: &mut String) {
        out.push('"');
        let bytes = s.as_bytes();
        let mut start = 0;
        for (i, &b) in bytes.iter().enumerate() {
            let esc = match b {
                b'"' => "\\\"",
                b'\\' => "\\\\",
                0x08 => "\\b",
                0x0c => "\\f",
                b'\n' => "\\n",
                b'\r' => "\\r",
                b'\t' => "\\t",
                0x00..=0x1f => {
                    if start < i { out.push_str(&s[start..i]); }
                    let _ = write!(out, "\\u{:04x}", b);
                    start = i + 1;
                    continue;
                }
                _ => continue,
            };
            if start < i { out.push_str(&s[start..i]); }
            out.push_str(esc);
            start = i + 1;
        }
        if start < bytes.len() { out.push_str(&s[start..]); }
        out.push('"');
    }
    fn write_i64(i: i64, out: &mut String) {
        if i.unsigned_abs() <= 9007199254740992 {
            let _ = write!(out, "{}", i);
        } else {
            out.push_str(&float_text(i as f64));
        }
    }
    fn write_f64(x: f64, out: &mut String) {
        if !x.is_finite() {
            out.push_str("null");
            return;
        }
        if x == 0.0 {
            out.push('0');
            return;
        }
        if x.fract() == 0.0 && x.abs() <= 9007199254740992.0 {
            let _ = write!(out, "{}", x as i64);
            return;
        }
        out.push_str(&float_text(x));
    }
    const MAX_JSON_DEPTH: usize = 512;

    // the value as JSON.stringify writes it: each key in its own order, each text and word as serde_json spells it, and
    // each number in ECMAScript's Number toString form (item 1854), where serde_json wrote `1e21` and a parsed integer
    // past 2 to the 53 in full (`12345678901234567890`, which JavaScript reads as a float, `12345678901234567000`)
    fn written(value: &Value, out: &mut String, depth: usize) {
        if depth > MAX_JSON_DEPTH {
            out.push_str("null");
            return;
        }
        match value {
            Value::Null => out.push_str("null"),
            Value::Bool(b) => out.push_str(if *b { "true" } else { "false" }),
            Value::Number(n) => write_number(n, out),
            Value::String(s) => write_json_str(s, out),
            Value::Array(items) => {
                out.push('[');
                for (at, item) in items.iter().enumerate() {
                    if at > 0 { out.push(',') }
                    written(item, out, depth + 1);
                }
                out.push(']');
            }
            Value::Object(map) => {
                out.push('{');
                for (at, (key, item)) in map.iter().enumerate() {
                    if at > 0 { out.push(',') }
                    write_json_str(key, out);
                    out.push(':');
                    written(item, out, depth + 1);
                }
                out.push('}');
            }
        }
    }
    fn written_any(v: &dyn Any, out: &mut String, depth: usize) {
        if depth > MAX_JSON_DEPTH {
            out.push_str("null");
            return;
        }
        let v = unwrap_any(v);
        if let Some(cell) = v.downcast_ref::<RefCell<Value>>() {
            if let Ok(borrowed) = cell.try_borrow() {
                written(&borrowed, out, depth + 1);
            } else {
                out.push_str("null");
            }
            return;
        }
        if let Some(val) = v.downcast_ref::<Value>() {
            written(val, out, depth + 1);
            return;
        }
        if let Some(s) = v.downcast_ref::<String>() {
            write_json_str(s, out);
            return;
        }
        if let Some(n) = v.downcast_ref::<i64>() {
            write_i64(*n, out);
            return;
        }
        if let Some(n) = v.downcast_ref::<f64>() {
            write_f64(*n, out);
            return;
        }
        if let Some(b) = v.downcast_ref::<bool>() {
            out.push_str(if *b { "true" } else { "false" });
            return;
        }
        if let Some(items) = v.downcast_ref::<Rc<RefCell<Vec<Boxed>>>>() {
            out.push('[');
            if let Ok(borrowed) = items.try_borrow() {
                for (at, item) in borrowed.iter().enumerate() {
                    if at > 0 { out.push(',') }
                    written_any(item, out, depth + 1);
                }
            }
            out.push(']');
            return;
        }
        if let Some(items) = v.downcast_ref::<Rc<RefCell<Vec<String>>>>() {
            out.push('[');
            if let Ok(borrowed) = items.try_borrow() {
                for (at, item) in borrowed.iter().enumerate() {
                    if at > 0 { out.push(',') }
                    write_json_str(item, out);
                }
            }
            out.push(']');
            return;
        }
        if let Some(items) = v.downcast_ref::<Rc<RefCell<Vec<i64>>>>() {
            out.push('[');
            if let Ok(borrowed) = items.try_borrow() {
                for (at, item) in borrowed.iter().enumerate() {
                    if at > 0 { out.push(',') }
                    write_i64(*item, out);
                }
            }
            out.push(']');
            return;
        }
        if let Some(items) = v.downcast_ref::<Rc<RefCell<Vec<f64>>>>() {
            out.push('[');
            if let Ok(borrowed) = items.try_borrow() {
                for (at, item) in borrowed.iter().enumerate() {
                    if at > 0 { out.push(',') }
                    write_f64(*item, out);
                }
            }
            out.push(']');
            return;
        }
        if let Some(items) = v.downcast_ref::<Rc<RefCell<Vec<bool>>>>() {
            out.push('[');
            if let Ok(borrowed) = items.try_borrow() {
                for (at, item) in borrowed.iter().enumerate() {
                    if at > 0 { out.push(',') }
                    out.push_str(if *item { "true" } else { "false" });
                }
            }
            out.push(']');
            return;
        }
        out.push_str("null");
    }
    // a whole number up to 2 to the 53 is its digits, and any other number is the float JavaScript reads it as
    fn write_number(n: &serde_json::Number, out: &mut String) {
        if let Some(i) = n.as_i64() {
            if i.unsigned_abs() <= 9007199254740992 {
                let _ = write!(out, "{}", i);
                return;
            }
        }
        if let Some(u) = n.as_u64() {
            if u <= 9007199254740992 {
                let _ = write!(out, "{}", u);
                return;
            }
        }
        out.push_str(&float_text(n.as_f64().unwrap_or(0.0)));
    }
    // ECMAScript's layout over the shortest round-trip digits (`{:e}` writes them), negative zero as `0`, and NaN or an
    // infinity as `null`, as JSON.stringify has them
    fn float_text(x: f64) -> String {
        if !x.is_finite() { return "null".to_string() }
        if x == 0.0 { return "0".to_string() }
        let shortest = format!("{:e}", x.abs());
        let (mantissa, exponent) = shortest.split_once('e').unwrap_or((shortest.as_str(), "0"));
        let digits: String = mantissa.chars().filter(|c| *c != '.').collect();
        let digits = digits.trim_end_matches('0').to_string();
        let digits = if digits.is_empty() { "0".to_string() } else { digits };
        let k = digits.len() as i64;
        let n = exponent.parse::<i64>().unwrap_or(0) + 1;
        let body = if k <= n && n <= 21 {
            format!("{}{}", digits, "0".repeat((n - k) as usize))
        } else if 0 < n && n <= 21 {
            format!("{}.{}", &digits[..n as usize], &digits[n as usize..])
        } else if -6 < n && n <= 0 {
            format!("0.{}{}", "0".repeat((-n) as usize), digits)
        } else {
            let e = n - 1;
            let sign = if e < 0 { "-" } else { "+" };
            if k == 1 { format!("{}e{}{}", digits, sign, e.abs()) } else { format!("{}.{}e{}{}", &digits[..1], &digits[1..], sign, e.abs()) }
        };
        if x < 0.0 { format!("-{}", body) } else { body }
    }
    fn json_of(v: &dyn Any, depth: usize) -> Value {
        if depth > MAX_JSON_DEPTH {
            return Value::Null;
        }
        let v = unwrap_any(v);
        if let Some(json) = v.downcast_ref::<RefCell<Value>>() {
            return json.try_borrow().map(|b| b.clone()).unwrap_or(Value::Null);
        }
        if let Some(json) = v.downcast_ref::<Value>() { return json.clone() }
        if let Some(s) = v.downcast_ref::<String>() { return Value::String(s.clone()) }
        if let Some(n) = v.downcast_ref::<i64>() { return Value::from(*n) }
        if let Some(n) = v.downcast_ref::<f64>() { return number_value(*n) }
        if let Some(b) = v.downcast_ref::<bool>() { return Value::Bool(*b) }
        if let Some(items) = v.downcast_ref::<Rc<RefCell<Vec<Boxed>>>>() {
            return items
                .try_borrow()
                .map(|b| Value::Array(b.iter().map(|item| json_of(item, depth + 1)).collect()))
                .unwrap_or(Value::Null);
        }
        if let Some(items) = v.downcast_ref::<Rc<RefCell<Vec<String>>>>() {
            return items
                .try_borrow()
                .map(|b| Value::Array(b.iter().map(|item| Value::String(item.clone())).collect()))
                .unwrap_or(Value::Null);
        }
        if let Some(items) = v.downcast_ref::<Rc<RefCell<Vec<i64>>>>() {
            return items
                .try_borrow()
                .map(|b| Value::Array(b.iter().map(|item| Value::from(*item)).collect()))
                .unwrap_or(Value::Null);
        }
        if let Some(items) = v.downcast_ref::<Rc<RefCell<Vec<f64>>>>() {
            return items
                .try_borrow()
                .map(|b| Value::Array(b.iter().map(|item| number_value(*item)).collect()))
                .unwrap_or(Value::Null);
        }
        if let Some(items) = v.downcast_ref::<Rc<RefCell<Vec<bool>>>>() {
            return items
                .try_borrow()
                .map(|b| Value::Array(b.iter().map(|item| Value::Bool(*item)).collect()))
                .unwrap_or(Value::Null);
        }
        Value::Null
    }
    // Move an unshared container's Value in O(1) when inserting into a parent; fall back to cloning when shared or self-referenced.
    fn take_json(field: Boxed) -> Value {
        if Rc::strong_count(&field) == 1 {
            if let Some(cell) = field.as_ref().downcast_ref::<RefCell<Value>>() {
                if let Ok(mut guard) = cell.try_borrow_mut() {
                    return std::mem::replace(&mut *guard, Value::Null);
                }
            }
            if let Some(inner) = field.as_ref().downcast_ref::<Boxed>() {
                if Rc::strong_count(inner) == 1 {
                    if let Some(cell) = inner.as_ref().downcast_ref::<RefCell<Value>>() {
                        if let Ok(mut guard) = cell.try_borrow_mut() {
                            return std::mem::replace(&mut *guard, Value::Null);
                        }
                    }
                }
            }
        }
        json_of(&field, 0)
    }
    pub fn try_parse(text: &str) -> Boxed {
        match serde_json::from_str::<Value>(text) {
            Ok(value) => boxed(value),
            Err(_) => Rc::new(ParseMiss),
        }
    }
    pub fn is_parse_miss<T: 'static>(value: T) -> bool {
        unwrap_any(&value).is::<ParseMiss>()
    }
    pub fn parse(text: String) -> Boxed { boxed(serde_json::from_str(&text).unwrap_or(Value::Null)) }
    pub fn stringify<T: 'static>(value: T) -> String {
        let mut out = String::new();
        written_any(&value, &mut out, 0);
        out
    }
    pub fn get_field<T: 'static>(value: T, key: String) -> Boxed {
        let v = unwrap_any(&value);
        if let Some(cell) = v.downcast_ref::<RefCell<Value>>() {
            return match &*cell.borrow() {
                Value::Object(map) => match map.get(&key) {
                    Some(child) => boxed_ref(child),
                    None => Rc::new(()),
                },
                _ => Rc::new(()),
            };
        }
        if let Some(val) = v.downcast_ref::<Value>() {
            return match val {
                Value::Object(map) => match map.get(&key) {
                    Some(child) => boxed_ref(child),
                    None => Rc::new(()),
                },
                _ => Rc::new(()),
            };
        }
        Rc::new(())
    }
    pub fn get_item<T: 'static>(value: T, index: i64) -> Boxed {
        if index < 0 { return Rc::new(()); }
        let idx = index as usize;
        let v = unwrap_any(&value);
        if let Some(cell) = v.downcast_ref::<RefCell<Value>>() {
            return match &*cell.borrow() {
                Value::Array(items) => match items.get(idx) {
                    Some(child) => boxed_ref(child),
                    None => Rc::new(()),
                },
                _ => Rc::new(()),
            };
        }
        if let Some(val) = v.downcast_ref::<Value>() {
            return match val {
                Value::Array(items) => match items.get(idx) {
                    Some(child) => boxed_ref(child),
                    None => Rc::new(()),
                },
                _ => Rc::new(()),
            };
        }
        if let Some(items) = v.downcast_ref::<Rc<RefCell<Vec<Boxed>>>>() {
            return match items.borrow().get(idx) {
                Some(item) => boxed(json_of(item, 0)),
                None => Rc::new(()),
            };
        }
        if let Some(items) = v.downcast_ref::<Rc<RefCell<Vec<String>>>>() {
            return match items.borrow().get(idx) {
                Some(s) => Rc::new(s.clone()),
                None => Rc::new(()),
            };
        }
        if let Some(items) = v.downcast_ref::<Rc<RefCell<Vec<i64>>>>() {
            return match items.borrow().get(idx) {
                Some(n) => Rc::new(*n),
                None => Rc::new(()),
            };
        }
        if let Some(items) = v.downcast_ref::<Rc<RefCell<Vec<f64>>>>() {
            return match items.borrow().get(idx) {
                Some(n) => Rc::new(*n),
                None => Rc::new(()),
            };
        }
        if let Some(items) = v.downcast_ref::<Rc<RefCell<Vec<bool>>>>() {
            return match items.borrow().get(idx) {
                Some(b) => Rc::new(*b),
                None => Rc::new(()),
            };
        }
        Rc::new(())
    }
    pub fn as_number<T: 'static>(value: T) -> f64 {
        let v = unwrap_any(&value);
        if let Some(n) = v.downcast_ref::<f64>() { return if n.is_finite() { *n } else { 0.0 }; }
        if let Some(n) = v.downcast_ref::<i64>() { return *n as f64; }
        if let Some(cell) = v.downcast_ref::<RefCell<Value>>() { return cell.borrow().as_f64().unwrap_or(0.0); }
        if let Some(val) = v.downcast_ref::<Value>() { return val.as_f64().unwrap_or(0.0); }
        0.0
    }
    pub fn as_text<T: 'static>(value: T) -> String {
        let v = unwrap_any(&value);
        if let Some(s) = v.downcast_ref::<String>() { return s.clone(); }
        if let Some(cell) = v.downcast_ref::<RefCell<Value>>() { return cell.borrow().as_str().map(|s| s.to_string()).unwrap_or_default(); }
        if let Some(val) = v.downcast_ref::<Value>() { return val.as_str().map(|s| s.to_string()).unwrap_or_default(); }
        String::new()
    }
    pub fn as_boolean<T: 'static>(value: T) -> bool {
        let v = unwrap_any(&value);
        if let Some(b) = v.downcast_ref::<bool>() { return *b; }
        if let Some(cell) = v.downcast_ref::<RefCell<Value>>() { return cell.borrow().as_bool().unwrap_or(false); }
        if let Some(val) = v.downcast_ref::<Value>() { return val.as_bool().unwrap_or(false); }
        false
    }
    pub fn is_null<T: 'static>(value: T) -> bool {
        let v = unwrap_any(&value);
        if let Some(cell) = v.downcast_ref::<RefCell<Value>>() { return cell.borrow().is_null(); }
        if let Some(val) = v.downcast_ref::<Value>() { return val.is_null(); }
        if v.is::<String>() || v.is::<i64>() || v.is::<bool>() { return false; }
        if let Some(n) = v.downcast_ref::<f64>() { return !n.is_finite(); }
        if v.is::<Rc<RefCell<Vec<Boxed>>>>()
            || v.is::<Rc<RefCell<Vec<String>>>>()
            || v.is::<Rc<RefCell<Vec<i64>>>>()
            || v.is::<Rc<RefCell<Vec<f64>>>>()
            || v.is::<Rc<RefCell<Vec<bool>>>>()
        {
            return false;
        }
        true
    }
    pub fn make_object() -> Boxed { Rc::new(RefCell::new(Value::Object(serde_json::Map::new()))) }
    // the container this module holds in a cell, when `value` is one (through a box of a box too)
    fn cell_of(value: &Boxed) -> Option<&RefCell<Value>> {
        unwrap_any(value).downcast_ref::<RefCell<Value>>()
    }
    // the field is read before the cell is borrowed, so a container set into itself is its copy, never a double borrow
    pub fn set_field(value: Boxed, key: String, field: Boxed) -> Boxed {
        let inner = take_json(field);
        if let Some(cell) = cell_of(&value) {
            if let Ok(mut guard) = cell.try_borrow_mut() {
                if let Value::Object(map) = &mut *guard { map.insert(key, inner); }
            }
            return value
        }
        let mut held = json_of(&value, 0);
        if let Value::Object(map) = &mut held { map.insert(key, inner); }
        Rc::new(RefCell::new(held))
    }
    pub fn make_array() -> Boxed { Rc::new(RefCell::new(Value::Array(Vec::new()))) }
    pub fn push_item(value: Boxed, item: Boxed) -> Boxed {
        let inner = take_json(item);
        if let Some(cell) = cell_of(&value) {
            if let Ok(mut guard) = cell.try_borrow_mut() {
                if let Value::Array(items) = &mut *guard { items.push(inner); }
            }
            return value
        }
        let mut held = json_of(&value, 0);
        if let Value::Array(items) = &mut held { items.push(inner); }
        Rc::new(RefCell::new(held))
    }
    pub trait IntoJsonNumber {
        fn into_json_number(self) -> f64;
    }
    impl IntoJsonNumber for f64 {
        fn into_json_number(self) -> f64 { self }
    }
    impl IntoJsonNumber for i64 {
        fn into_json_number(self) -> f64 { self as f64 }
    }
    pub fn from_text(value: String) -> Boxed { Rc::new(value) }
    pub fn from_number(value: impl IntoJsonNumber) -> Boxed { Rc::new(value.into_json_number()) }
    pub fn from_boolean(value: bool) -> Boxed { Rc::new(value) }
    pub fn make_null() -> Boxed { Rc::new(()) }
    // the shape questions: what a parsed value is, so a reader can walk it without guessing
    pub fn is_array(value: Boxed) -> bool {
        let v = unwrap_any(&value);
        if let Some(cell) = v.downcast_ref::<RefCell<Value>>() { return cell.borrow().is_array(); }
        if let Some(val) = v.downcast_ref::<Value>() { return val.is_array(); }
        v.is::<Rc<RefCell<Vec<Boxed>>>>()
            || v.is::<Rc<RefCell<Vec<String>>>>()
            || v.is::<Rc<RefCell<Vec<i64>>>>()
            || v.is::<Rc<RefCell<Vec<f64>>>>()
            || v.is::<Rc<RefCell<Vec<bool>>>>()
    }
    pub fn is_object(value: Boxed) -> bool {
        let v = unwrap_any(&value);
        if let Some(cell) = v.downcast_ref::<RefCell<Value>>() { return cell.borrow().is_object(); }
        if let Some(val) = v.downcast_ref::<Value>() { return val.is_object(); }
        false
    }
    pub fn is_text(value: Boxed) -> bool {
        let v = unwrap_any(&value);
        if v.is::<String>() { return true; }
        if let Some(cell) = v.downcast_ref::<RefCell<Value>>() { return cell.borrow().is_string(); }
        if let Some(val) = v.downcast_ref::<Value>() { return val.is_string(); }
        false
    }
    pub fn is_boolean(value: Boxed) -> bool {
        let v = unwrap_any(&value);
        if v.is::<bool>() { return true; }
        if let Some(cell) = v.downcast_ref::<RefCell<Value>>() { return cell.borrow().is_boolean(); }
        if let Some(val) = v.downcast_ref::<Value>() { return val.is_boolean(); }
        false
    }
    pub fn array_size(value: Boxed) -> i64 {
        let v = unwrap_any(&value);
        if let Some(cell) = v.downcast_ref::<RefCell<Value>>() {
            return cell.borrow().as_array().map(|items| items.len() as i64).unwrap_or(0);
        }
        if let Some(val) = v.downcast_ref::<Value>() {
            return val.as_array().map(|items| items.len() as i64).unwrap_or(0);
        }
        if let Some(items) = v.downcast_ref::<Rc<RefCell<Vec<Boxed>>>>() { return items.borrow().len() as i64; }
        if let Some(items) = v.downcast_ref::<Rc<RefCell<Vec<String>>>>() { return items.borrow().len() as i64; }
        if let Some(items) = v.downcast_ref::<Rc<RefCell<Vec<i64>>>>() { return items.borrow().len() as i64; }
        if let Some(items) = v.downcast_ref::<Rc<RefCell<Vec<f64>>>>() { return items.borrow().len() as i64; }
        if let Some(items) = v.downcast_ref::<Rc<RefCell<Vec<bool>>>>() { return items.borrow().len() as i64; }
        0
    }
    pub fn array_item(value: Boxed, index: i64) -> Boxed { get_item(value, index) }
    pub fn object_keys(value: Boxed) -> Vec<String> {
        let v = unwrap_any(&value);
        if let Some(cell) = v.downcast_ref::<RefCell<Value>>() {
            return cell.borrow().as_object().map(|map| map.keys().cloned().collect()).unwrap_or_default();
        }
        if let Some(val) = v.downcast_ref::<Value>() {
            return val.as_object().map(|map| map.keys().cloned().collect()).unwrap_or_default();
        }
        Vec::new()
    }
}
