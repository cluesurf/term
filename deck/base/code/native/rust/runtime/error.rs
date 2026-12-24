// Thin Rust exception downcast shim for `@fate/base/error`.
// Label formatting and cycle checks run in pure Term (`@fate/base/error/inspect`).
mod error {
    use std::any::Any;
    use std::rc::Rc;

    pub fn read_exception_flow(raised: super::TermException) -> Vec<String> {
        raised.flow.iter().map(|entry| entry.as_ref().to_string()).collect()
    }

    pub fn exception_base(raised: super::TermException) -> Rc<dyn Any> {
        raised.base.clone()
    }

    pub fn cause_present(value: Rc<dyn Any>) -> bool {
        !value.is::<()>()
    }

    pub fn cause_next(value: Rc<dyn Any>) -> Rc<dyn Any> {
        value
            .downcast_ref::<super::TermException>()
            .map(|entry| entry.base.clone())
            .unwrap_or_else(|| Rc::new(()) as Rc<dyn Any>)
    }

    pub fn cause_same(left: Rc<dyn Any>, right: Rc<dyn Any>) -> bool {
        Rc::ptr_eq(&left, &right)
    }

    pub fn cause_form(value: Rc<dyn Any>) -> String {
        value
            .downcast_ref::<super::TermException>()
            .map(|entry| entry.form.clone())
            .unwrap_or_default()
    }

    pub fn cause_note(value: Rc<dyn Any>) -> String {
        if let Some(entry) = value.downcast_ref::<super::TermException>() {
            return entry.note.clone();
        }
        value.downcast_ref::<String>().cloned().unwrap_or_default()
    }
}
