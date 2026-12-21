// Minimal raw byte buffer and host UTF-8 primitives over Rust.
mod octets {
    use std::any::Any;
    use std::cell::RefCell;
    use std::rc::Rc;

    pub fn from_text(text: impl AsRef<str>) -> Vec<u8> {
        text.as_ref().as_bytes().to_vec()
    }

    pub fn to_text(value: impl AsRef<[u8]>) -> String {
        String::from_utf8_lossy(value.as_ref()).into_owned()
    }

    pub fn try_decode_text_box(value: impl AsRef<[u8]>) -> Rc<dyn Any> {
        match std::str::from_utf8(value.as_ref()) {
            Ok(decoded) => Rc::new(decoded.to_owned()),
            Err(_) => Rc::new(()),
        }
    }

    pub fn try_is_present(value: Rc<dyn Any>) -> bool {
        value.downcast_ref::<()>().is_none()
    }

    pub fn try_as_text(value: Rc<dyn Any>) -> String {
        match value.downcast_ref::<String>() {
            Some(text) => text.clone(),
            None => String::new(),
        }
    }

    pub fn length(value: impl AsRef<[u8]>) -> i64 {
        value.as_ref().len() as i64
    }

    pub fn allocate(count: i64) -> Vec<u8> {
        vec![0_u8; if count <= 0 { 0 } else { count as usize }]
    }

    pub fn byte_at(value: impl AsRef<[u8]>, index: i64) -> i64 {
        let bytes = value.as_ref();
        if index < 0 || (index as usize) >= bytes.len() {
            -1
        } else {
            bytes[index as usize] as i64
        }
    }

    pub fn from_byte_list(values: Rc<RefCell<Vec<i64>>>) -> Vec<u8> {
        values
            .borrow()
            .iter()
            .map(|item| (*item & 255) as u8)
            .collect()
    }

    pub fn utf8_byte_length(value: impl AsRef<str>) -> i64 {
        value.as_ref().len() as i64
    }
}
