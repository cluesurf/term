mod json {
    // A JSON value is a boxed dynamic like any other (decision term/compiler/011). A text, number, boolean or null is the
    // Term value itself in the box, an array or object is the serde_json::Value in the box, read through these accessors.
    // An array or object this module makes or parses is held in a RefCell, so set-field and push-item change the value
    // they are handed and answer it, as node's binding does: a call whose answer is dropped still changes the
    // container (item 1790; the copy it made before left a statement's container empty, T-1768). A field read out of a
    // container is a copy of it, so a change to that read does not reach the container it came from.
    use serde_json::Value;
    use std::any::Any;
    use std::cell::RefCell;
    use std::rc::Rc;
    type Boxed = Rc<dyn Any>;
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
    // a whole float writes as a whole number, as it does on TypeScript. Negative zero stays a float, so a read keeps its sign
    fn number_value(n: f64) -> Value {
        if n == 0.0 && n.is_sign_negative() { return Value::from(n) }
        if n.fract() == 0.0 && n.abs() < 9007199254740992.0 { return Value::from(n as i64) }
        Value::from(n)
    }
    // the value as JSON.stringify writes it: each key in its own order, each text and word as serde_json spells it, and
    // each number in ECMAScript's Number toString form (item 1854), where serde_json wrote `1e21` and a parsed integer
    // past 2 to the 53 in full (`12345678901234567890`, which JavaScript reads as a float, `12345678901234567000`)
    fn written(value: &Value, out: &mut String) {
        match value {
            Value::Number(n) => out.push_str(&number_text(n)),
            Value::Array(items) => {
                out.push('[');
                for (at, item) in items.iter().enumerate() {
                    if at > 0 { out.push(',') }
                    written(item, out);
                }
                out.push(']');
            }
            Value::Object(map) => {
                out.push('{');
                for (at, (key, item)) in map.iter().enumerate() {
                    if at > 0 { out.push(',') }
                    out.push_str(&serde_json::to_string(key).unwrap_or_default());
                    out.push(':');
                    written(item, out);
                }
                out.push('}');
            }
            other => out.push_str(&serde_json::to_string(other).unwrap_or_default()),
        }
    }
    // a whole number up to 2 to the 53 is its digits, and any other number is the float JavaScript reads it as
    fn number_text(n: &serde_json::Number) -> String {
        if let Some(i) = n.as_i64() { if i.unsigned_abs() <= 9007199254740992 { return i.to_string() } }
        if let Some(u) = n.as_u64() { if u <= 9007199254740992 { return u.to_string() } }
        float_text(n.as_f64().unwrap_or(0.0))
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
    fn json_of(v: &dyn Any) -> Value {
        let v: &dyn Any = match v.downcast_ref::<Boxed>() {
            Some(inner) => inner.as_ref(),
            None => v,
        };
        if let Some(json) = v.downcast_ref::<RefCell<Value>>() { return json.borrow().clone() }
        if let Some(json) = v.downcast_ref::<Value>() { return json.clone() }
        if let Some(s) = v.downcast_ref::<String>() { return Value::String(s.clone()) }
        if let Some(n) = v.downcast_ref::<i64>() { return Value::from(*n) }
        if let Some(n) = v.downcast_ref::<f64>() { return number_value(*n) }
        if let Some(b) = v.downcast_ref::<bool>() { return Value::Bool(*b) }
        if let Some(items) = v.downcast_ref::<Rc<RefCell<Vec<Boxed>>>>() {
            return Value::Array(items.borrow().iter().map(|item| json_of(item)).collect())
        }
        if let Some(items) = v.downcast_ref::<Rc<RefCell<Vec<String>>>>() {
            return Value::Array(items.borrow().iter().map(|item| Value::String(item.clone())).collect())
        }
        if let Some(items) = v.downcast_ref::<Rc<RefCell<Vec<i64>>>>() {
            return Value::Array(items.borrow().iter().map(|item| Value::from(*item)).collect())
        }
        Value::Null
    }
    pub fn parse(text: String) -> Boxed { boxed(serde_json::from_str(&text).unwrap_or(Value::Null)) }
    pub fn stringify<T: 'static>(value: T) -> String {
        let mut out = String::new();
        written(&json_of(&value), &mut out);
        out
    }
    pub fn get_field<T: 'static>(value: T, key: String) -> Boxed { boxed(json_of(&value).get(&key).cloned().unwrap_or(Value::Null)) }
    pub fn get_item<T: 'static>(value: T, index: i64) -> Boxed { boxed(json_of(&value).get(index as usize).cloned().unwrap_or(Value::Null)) }
    pub fn as_number<T: 'static>(value: T) -> f64 { json_of(&value).as_f64().unwrap_or(0.0) }
    pub fn as_text<T: 'static>(value: T) -> String { json_of(&value).as_str().map(|s| s.to_string()).unwrap_or_default() }
    pub fn as_boolean<T: 'static>(value: T) -> bool { json_of(&value).as_bool().unwrap_or(false) }
    pub fn is_null<T: 'static>(value: T) -> bool { json_of(&value).is_null() }
    pub fn make_object() -> Boxed { Rc::new(RefCell::new(Value::Object(serde_json::Map::new()))) }
    // the container this module holds in a cell, when `value` is one (through a box of a box too)
    fn cell_of(value: &Boxed) -> Option<&RefCell<Value>> {
        let v: &dyn Any = match value.downcast_ref::<Boxed>() {
            Some(inner) => inner.as_ref(),
            None => value.as_ref(),
        };
        v.downcast_ref::<RefCell<Value>>()
    }
    // the field is read before the cell is borrowed, so a container set into itself is its copy, never a double borrow
    pub fn set_field(value: Boxed, key: String, field: Boxed) -> Boxed {
        let inner = json_of(&field);
        if let Some(cell) = cell_of(&value) {
            if let Value::Object(map) = &mut *cell.borrow_mut() { map.insert(key, inner); }
            return value
        }
        let mut held = json_of(&value);
        if let Value::Object(map) = &mut held { map.insert(key, inner); }
        Rc::new(RefCell::new(held))
    }
    pub fn make_array() -> Boxed { Rc::new(RefCell::new(Value::Array(Vec::new()))) }
    pub fn push_item(value: Boxed, item: Boxed) -> Boxed {
        let inner = json_of(&item);
        if let Some(cell) = cell_of(&value) {
            if let Value::Array(items) = &mut *cell.borrow_mut() { items.push(inner); }
            return value
        }
        let mut held = json_of(&value);
        if let Value::Array(items) = &mut held { items.push(inner); }
        Rc::new(RefCell::new(held))
    }
    pub fn from_text(value: String) -> Boxed { Rc::new(value) }
    pub fn from_number(value: f64) -> Boxed { Rc::new(value) }
    pub fn from_boolean(value: bool) -> Boxed { Rc::new(value) }
    pub fn make_null() -> Boxed { Rc::new(()) }
    // the shape questions: what a parsed value is, so a reader can walk it without guessing
    pub fn is_array(value: Boxed) -> bool { json_of(&value).is_array() }
    pub fn is_object(value: Boxed) -> bool { json_of(&value).is_object() }
    pub fn is_text(value: Boxed) -> bool { json_of(&value).is_string() }
    pub fn is_boolean(value: Boxed) -> bool { json_of(&value).is_boolean() }
    pub fn array_size(value: Boxed) -> i64 { json_of(&value).as_array().map(|items| items.len() as i64).unwrap_or(0) }
    pub fn array_item(value: Boxed, index: i64) -> Boxed { get_item(value, index) }
    pub fn object_keys(value: Boxed) -> Vec<String> {
        json_of(&value).as_object().map(|map| map.keys().cloned().collect()).unwrap_or_default()
    }
}
