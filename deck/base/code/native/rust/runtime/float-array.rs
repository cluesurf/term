// Contiguous typed-array storage primitives for Rust. Reached only through the public float/array API.
mod float_array {
    use std::any::Any;
    use std::cell::RefCell;
    use std::rc::Rc;

    pub fn make_float64(length: i64) -> Rc<dyn Any> {
        Rc::new(RefCell::new(vec![0.0_f64; length as usize])) as Rc<dyn Any>
    }

    pub fn from_list_float64(values: Rc<RefCell<Vec<f64>>>) -> Rc<dyn Any> {
        Rc::new(RefCell::new(values.borrow().clone())) as Rc<dyn Any>
    }

    pub fn to_list_float64(dock: Rc<dyn Any>) -> Rc<RefCell<Vec<f64>>> {
        let cloned = dock
            .downcast_ref::<RefCell<Vec<f64>>>()
            .unwrap()
            .borrow()
            .clone();
        Rc::new(RefCell::new(cloned))
    }

    pub fn length_float64(dock: Rc<dyn Any>) -> i64 {
        dock.downcast_ref::<RefCell<Vec<f64>>>()
            .unwrap()
            .borrow()
            .len() as i64
    }

    pub fn get_float64(dock: Rc<dyn Any>, index: i64) -> f64 {
        dock.downcast_ref::<RefCell<Vec<f64>>>()
            .unwrap()
            .borrow()[index as usize]
    }

    pub fn set_float64(dock: Rc<dyn Any>, index: i64, value: f64) {
        let mut buf = dock
            .downcast_ref::<RefCell<Vec<f64>>>()
            .unwrap()
            .borrow_mut();
        buf[index as usize] = value;
    }

    pub fn make_int32(length: i64) -> Rc<dyn Any> {
        Rc::new(RefCell::new(vec![0_i32; length as usize])) as Rc<dyn Any>
    }

    pub fn from_list_int32(values: Rc<RefCell<Vec<i64>>>) -> Rc<dyn Any> {
        let converted: Vec<i32> = values.borrow().iter().map(|&x| x as i32).collect();
        Rc::new(RefCell::new(converted)) as Rc<dyn Any>
    }

    pub fn to_list_int32(dock: Rc<dyn Any>) -> Rc<RefCell<Vec<i64>>> {
        let converted: Vec<i64> = dock
            .downcast_ref::<RefCell<Vec<i32>>>()
            .unwrap()
            .borrow()
            .iter()
            .map(|&x| x as i64)
            .collect();
        Rc::new(RefCell::new(converted))
    }

    pub fn length_int32(dock: Rc<dyn Any>) -> i64 {
        dock.downcast_ref::<RefCell<Vec<i32>>>()
            .unwrap()
            .borrow()
            .len() as i64
    }

    pub fn get_int32(dock: Rc<dyn Any>, index: i64) -> i64 {
        dock.downcast_ref::<RefCell<Vec<i32>>>()
            .unwrap()
            .borrow()[index as usize] as i64
    }

    pub fn set_int32(dock: Rc<dyn Any>, index: i64, value: i64) {
        let mut buf = dock
            .downcast_ref::<RefCell<Vec<i32>>>()
            .unwrap()
            .borrow_mut();
        buf[index as usize] = value as i32;
    }
}
