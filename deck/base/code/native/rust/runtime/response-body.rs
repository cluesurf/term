// HTTP response body reader for Rust. On this backend the HTTP runtime buffers
// the body as UTF-8 text inside the response dock (`Rc<dyn Any>`), so `text`
// clones it out, `bytes` hands back its UTF-8 bytes, and `json_body` parses it
// through `serde_json` into a dynamic `serde_json::Value`. Reached only through
// `@term/base/network/http/response`.
mod response_body {
    use std::any::Any;
    use std::rc::Rc;

    pub fn text(raw: Rc<dyn Any>) -> String {
        raw.downcast_ref::<String>().cloned().unwrap_or_default()
    }

    pub fn bytes(raw: Rc<dyn Any>) -> Rc<dyn Any> {
        let body = raw.downcast_ref::<String>().cloned().unwrap_or_default();
        Rc::new(body.into_bytes()) as Rc<dyn Any>
    }

    pub fn json_body(raw: Rc<dyn Any>) -> Rc<dyn Any> {
        let body = raw.downcast_ref::<String>().cloned().unwrap_or_default();
        let parsed = serde_json::from_str::<serde_json::Value>(&body)
            .unwrap_or(serde_json::Value::Null);
        Rc::new(parsed) as Rc<dyn Any>
    }
}
