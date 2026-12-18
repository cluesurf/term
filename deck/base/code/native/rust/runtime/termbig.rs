// Arbitrary-precision integers over Rust `num_bigint::BigInt`. Reached through `native/rust/integer/big.term`.
mod termbig {
    use num_bigint::BigInt;
    use std::any::Any;
    use std::cmp::Ordering;
    use std::rc::Rc;
    use std::str::FromStr;

    fn unbox(value: &Rc<dyn Any>) -> &BigInt {
        value.downcast_ref::<BigInt>().unwrap()
    }

    pub fn parse(value: impl AsRef<str>) -> Rc<dyn Any> {
        Rc::new(BigInt::from_str(value.as_ref()).unwrap()) as Rc<dyn Any>
    }

    pub fn from_int(value: i64) -> Rc<dyn Any> {
        Rc::new(BigInt::from(value)) as Rc<dyn Any>
    }

    pub fn text(value: Rc<dyn Any>) -> String {
        unbox(&value).to_string()
    }

    pub fn add(a: Rc<dyn Any>, b: Rc<dyn Any>) -> Rc<dyn Any> {
        Rc::new(unbox(&a) + unbox(&b)) as Rc<dyn Any>
    }

    pub fn subtract(a: Rc<dyn Any>, b: Rc<dyn Any>) -> Rc<dyn Any> {
        Rc::new(unbox(&a) - unbox(&b)) as Rc<dyn Any>
    }

    pub fn multiply(a: Rc<dyn Any>, b: Rc<dyn Any>) -> Rc<dyn Any> {
        Rc::new(unbox(&a) * unbox(&b)) as Rc<dyn Any>
    }

    pub fn divide(a: Rc<dyn Any>, b: Rc<dyn Any>) -> Rc<dyn Any> {
        Rc::new(unbox(&a) / unbox(&b)) as Rc<dyn Any>
    }

    pub fn remainder(a: Rc<dyn Any>, b: Rc<dyn Any>) -> Rc<dyn Any> {
        Rc::new(unbox(&a) % unbox(&b)) as Rc<dyn Any>
    }

    pub fn negate(value: Rc<dyn Any>) -> Rc<dyn Any> {
        Rc::new(-unbox(&value)) as Rc<dyn Any>
    }

    pub fn compare(a: Rc<dyn Any>, b: Rc<dyn Any>) -> i64 {
        match unbox(&a).cmp(unbox(&b)) {
            Ordering::Less => -1i64,
            Ordering::Equal => 0i64,
            Ordering::Greater => 1i64,
        }
    }
}
