// Contiguous typed-array and BLAS/FFT kernels for Rust. Reached only through the public float/array API.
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

    pub fn dot_float64(left: Rc<RefCell<Vec<f64>>>, right: Rc<RefCell<Vec<f64>>>) -> f64 {
        let left_guard = left.borrow();
        let right_guard = right.borrow();
        let a: &[f64] = &left_guard;
        let b: &[f64] = &right_guard;
        let count = a.len().min(b.len());
        let mut sum0 = 0.0_f64;
        let mut sum1 = 0.0_f64;
        let mut sum2 = 0.0_f64;
        let mut sum3 = 0.0_f64;
        let mut index = 0usize;
        while index + 4 <= count {
            sum0 = a[index].mul_add(b[index], sum0);
            sum1 = a[index + 1].mul_add(b[index + 1], sum1);
            sum2 = a[index + 2].mul_add(b[index + 2], sum2);
            sum3 = a[index + 3].mul_add(b[index + 3], sum3);
            index += 4;
        }
        let mut total = (sum0 + sum1) + (sum2 + sum3);
        while index < count {
            total = a[index].mul_add(b[index], total);
            index += 1;
        }
        total
    }

    pub fn gemm_float64(
        left: Rc<RefCell<Vec<f64>>>,
        right: Rc<RefCell<Vec<f64>>>,
        left_rows: i64,
        inner_size: i64,
        right_columns: i64,
    ) -> Rc<RefCell<Vec<f64>>> {
        let m = left_rows as usize;
        let k = inner_size as usize;
        let n = right_columns as usize;
        if m == 0 || n == 0 {
            return Rc::new(RefCell::new(Vec::<f64>::new()));
        }
        let left_guard = left.borrow();
        let right_guard = right.borrow();
        let a: &[f64] = &left_guard;
        let b: &[f64] = &right_guard;
        let mut c = vec![0.0_f64; m * n];
        let mut row_block = 0usize;
        while row_block < m {
            let row_end = (row_block + 32).min(m);
            let mut inner_block = 0usize;
            while inner_block < k {
                let inner_end = (inner_block + 32).min(k);
                let mut col_block = 0usize;
                while col_block < n {
                    let col_end = (col_block + 32).min(n);
                    for row in row_block..row_end {
                        let a_row = row * k;
                        let c_slice = &mut c[row * n + col_block..row * n + col_end];
                        for inner in inner_block..inner_end {
                            let a_val = a[a_row + inner];
                            if a_val != 0.0 {
                                let b_slice = &b[inner * n + col_block..inner * n + col_end];
                                for (dst, &bv) in c_slice.iter_mut().zip(b_slice.iter()) {
                                    *dst = a_val.mul_add(bv, *dst);
                                }
                            }
                        }
                    }
                    col_block += 32;
                }
                inner_block += 32;
            }
            row_block += 32;
        }
        Rc::new(RefCell::new(c))
    }

    pub fn gemv_float64(
        values: Rc<RefCell<Vec<f64>>>,
        vector: Rc<RefCell<Vec<f64>>>,
        rows: i64,
        columns: i64,
    ) -> Rc<RefCell<Vec<f64>>> {
        let row_count = rows as usize;
        let col_count = columns as usize;
        let values_guard = values.borrow();
        let vector_guard = vector.borrow();
        let a: &[f64] = &values_guard;
        let x: &[f64] = &vector_guard;
        let mut output = Vec::with_capacity(row_count);
        for row in 0..row_count {
            let row_slice = &a[row * col_count..row * col_count + col_count];
            let mut sum0 = 0.0_f64;
            let mut sum1 = 0.0_f64;
            let mut sum2 = 0.0_f64;
            let mut sum3 = 0.0_f64;
            let mut col = 0usize;
            while col + 4 <= col_count {
                sum0 = row_slice[col].mul_add(x[col], sum0);
                sum1 = row_slice[col + 1].mul_add(x[col + 1], sum1);
                sum2 = row_slice[col + 2].mul_add(x[col + 2], sum2);
                sum3 = row_slice[col + 3].mul_add(x[col + 3], sum3);
                col += 4;
            }
            let mut total = (sum0 + sum1) + (sum2 + sum3);
            while col < col_count {
                total = row_slice[col].mul_add(x[col], total);
                col += 1;
            }
            output.push(total);
        }
        Rc::new(RefCell::new(output))
    }

    pub fn fft_float64(real_dock: Rc<dyn Any>, imaginary_dock: Rc<dyn Any>, is_inverse: bool) {
        let mut real_guard = real_dock
            .downcast_ref::<RefCell<Vec<f64>>>()
            .unwrap()
            .borrow_mut();
        let mut imag_guard = imaginary_dock
            .downcast_ref::<RefCell<Vec<f64>>>()
            .unwrap()
            .borrow_mut();
        let real: &mut [f64] = &mut real_guard;
        let imag: &mut [f64] = &mut imag_guard;
        let count = real.len().min(imag.len());
        let mut j = 0usize;
        for i in 1..count {
            let mut bit = count >> 1;
            while (j & bit) != 0 {
                j ^= bit;
                bit >>= 1;
            }
            j ^= bit;
            if i < j {
                real.swap(i, j);
                imag.swap(i, j);
            }
        }
        let sign = if is_inverse { 1.0_f64 } else { -1.0_f64 };
        let mut size = 2usize;
        while size <= count {
            let half = size >> 1;
            let angle = sign * (2.0_f64 * std::f64::consts::PI / (size as f64));
            let (step_imag, step_real) = angle.sin_cos();
            let mut start = 0usize;
            while start < count {
                let mut twiddle_real = 1.0_f64;
                let mut twiddle_imag = 0.0_f64;
                for offset in 0..half {
                    let even = start + offset;
                    let odd = even + half;
                    let even_real = real[even];
                    let even_imag = imag[even];
                    let odd_real = real[odd];
                    let odd_imag = imag[odd];
                    let prod_real = odd_real * twiddle_real - odd_imag * twiddle_imag;
                    let prod_imag = odd_real * twiddle_imag + odd_imag * twiddle_real;
                    real[odd] = even_real - prod_real;
                    imag[odd] = even_imag - prod_imag;
                    real[even] = even_real + prod_real;
                    imag[even] = even_imag + prod_imag;
                    let next_real = twiddle_real * step_real - twiddle_imag * step_imag;
                    twiddle_imag = twiddle_real * step_imag + twiddle_imag * step_real;
                    twiddle_real = next_real;
                }
                start += size;
            }
            size <<= 1;
        }
        if is_inverse && count > 0 {
            let scale = 1.0_f64 / (count as f64);
            for value in real.iter_mut() {
                *value *= scale;
            }
            for value in imag.iter_mut() {
                *value *= scale;
            }
        }
    }
}
