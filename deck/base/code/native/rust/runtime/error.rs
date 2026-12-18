// Structured exception inspection and cause-chain traversal over Rust.
mod error {
    use std::any::Any;
    use std::rc::Rc;

    pub fn read_exception_flow(raised: super::TermException) -> Vec<String> {
        raised
            .flow
            .iter()
            .map(|entry| entry.as_ref().to_string())
            .collect()
    }

    pub fn exception_site(_raised: super::TermException) -> Rc<dyn Any> {
        Rc::new(()) as Rc<dyn Any>
    }

    pub fn exception_base(raised: super::TermException) -> Rc<dyn Any> {
        raised.base.clone()
    }

    pub fn cause_present(value: Rc<dyn Any>) -> bool {
        !value.is::<()>()
    }

    pub fn cause_is_some(_value: Rc<dyn Any>) -> bool {
        false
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

    pub fn cause_label(value: Rc<dyn Any>) -> String {
        if let Some(entry) = value.downcast_ref::<super::TermException>() {
            if !entry.form.is_empty() && !entry.note.is_empty() {
                return format!("{}: {}", entry.form, entry.note);
            }
            if !entry.note.is_empty() {
                return entry.note.clone();
            }
            return entry.form.clone();
        }
        if let Some(text) = value.downcast_ref::<String>() {
            return text.clone();
        }
        String::new()
    }
}
