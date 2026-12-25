// Named `strings`, not `text`: a runtime's namespace sits in the program's own, and the render runtime has a task
// `text` (a text node), so a program reaching both did not build (native-dom-0042).
mod strings {
    pub fn concat(mut a: String, b: impl AsRef<str>) -> String {
        a.push_str(b.as_ref());
        a
    }
    pub fn from_value<T: 'static>(value: T) -> String {
        let v: &dyn std::any::Any = &value;
        let v: &dyn std::any::Any = match v.downcast_ref::<std::rc::Rc<dyn std::any::Any>>() {
            Some(boxed) => boxed.as_ref(),
            None => v,
        };
        if let Some(s) = v.downcast_ref::<String>() { return s.clone() }
        if let Some(n) = v.downcast_ref::<i64>() { return n.to_string() }
        if let Some(n) = v.downcast_ref::<f64>() { return n.to_string() }
        if let Some(b) = v.downcast_ref::<bool>() { return b.to_string() }
        String::new()
    }
    pub fn upper(s: impl AsRef<str>) -> String { s.as_ref().to_uppercase() }
    pub fn lower(s: impl AsRef<str>) -> String { s.as_ref().to_lowercase() }
    pub fn trim(s: impl AsRef<str>) -> String { s.as_ref().trim().to_string() }
    pub fn repeated(s: impl AsRef<str>, n: i64) -> String {
        let h = s.as_ref();
        if n <= 0 || h.is_empty() { return String::new(); }
        h.repeat(n as usize)
    }
    pub fn contains(s: impl AsRef<str>, part: impl AsRef<str>) -> bool { s.as_ref().contains(part.as_ref()) }
    pub fn starts_with(s: impl AsRef<str>, prefix: impl AsRef<str>) -> bool { s.as_ref().starts_with(prefix.as_ref()) }
    pub fn ends_with(s: impl AsRef<str>, suffix: impl AsRef<str>) -> bool { s.as_ref().ends_with(suffix.as_ref()) }
    pub fn replace(s: impl AsRef<str>, from: impl AsRef<str>, to: impl AsRef<str>) -> String {
        s.as_ref().replace(from.as_ref(), to.as_ref())
    }
    pub fn slice(s: impl AsRef<str>, start: i64, end: i64) -> String {
        if end <= 0 || start >= end { return String::new(); }
        let h = s.as_ref();
        let begin = (start.max(0) as u64).min(usize::MAX as u64) as usize;
        let finish = (end as u64).min(usize::MAX as u64) as usize;
        if finish <= begin { return String::new(); }
        if h.is_ascii() { return h[begin.min(finish.min(h.len()))..finish.min(h.len())].to_string(); }
        h.chars().skip(begin).take(finish - begin).collect()
    }
}
