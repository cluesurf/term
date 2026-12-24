// Hardware 128-bit SIMD runtime over Rust (`std::arch::aarch64` NEON on Apple Silicon / ARM64,
// `std::arch::x86_64` SSE2/FMA on x86_64, with portable scalar fallback on other targets).
// Reached only through the public `@fate/base/simd` API.
#[allow(dead_code)]
mod simd {
    #[repr(C, align(16))]
    #[derive(Clone, Copy, Debug, PartialEq)]
    pub struct SimdF32x4(pub [f32; 4]);

    #[repr(C, align(16))]
    #[derive(Clone, Copy, Debug, PartialEq)]
    pub struct SimdF64x2(pub [f64; 2]);

    #[repr(C, align(16))]
    #[derive(Clone, Copy, Debug, PartialEq, Eq)]
    pub struct SimdI32x4(pub [i32; 4]);

    #[repr(C, align(16))]
    #[derive(Clone, Copy, Debug, PartialEq, Eq)]
    pub struct SimdU8x16(pub [u8; 16]);

    // ---- f32x4 ----

    #[inline(always)]
    pub fn f32x4_splat(value: f64) -> SimdF32x4 {
        let lane = value as f32;
        #[cfg(target_arch = "aarch64")]
        unsafe {
            use std::arch::aarch64::*;
            let mut out = SimdF32x4([0.0; 4]);
            vst1q_f32(out.0.as_mut_ptr(), vdupq_n_f32(lane));
            out
        }
        #[cfg(target_arch = "x86_64")]
        unsafe {
            use std::arch::x86_64::*;
            let mut out = SimdF32x4([0.0; 4]);
            _mm_store_ps(out.0.as_mut_ptr(), _mm_set1_ps(lane));
            out
        }
        #[cfg(not(any(target_arch = "aarch64", target_arch = "x86_64")))]
        {
            SimdF32x4([lane, lane, lane, lane])
        }
    }

    #[inline(always)]
    pub fn f32x4_from_lanes(lane_0: f64, lane_1: f64, lane_2: f64, lane_3: f64) -> SimdF32x4 {
        SimdF32x4([lane_0 as f32, lane_1 as f32, lane_2 as f32, lane_3 as f32])
    }

    #[inline(always)]
    pub fn f32x4_lane(vector: SimdF32x4, index: i64) -> f64 {
        if (0..4).contains(&index) {
            vector.0[index as usize] as f64
        } else {
            0.0
        }
    }

    #[inline(always)]
    pub fn f32x4_with_lane(mut vector: SimdF32x4, index: i64, value: f64) -> SimdF32x4 {
        if (0..4).contains(&index) {
            vector.0[index as usize] = value as f32;
        }
        vector
    }

    #[inline(always)]
    pub fn f32x4_add(left: SimdF32x4, right: SimdF32x4) -> SimdF32x4 {
        #[cfg(target_arch = "aarch64")]
        unsafe {
            use std::arch::aarch64::*;
            let mut out = SimdF32x4([0.0; 4]);
            let a = vld1q_f32(left.0.as_ptr());
            let b = vld1q_f32(right.0.as_ptr());
            vst1q_f32(out.0.as_mut_ptr(), vaddq_f32(a, b));
            out
        }
        #[cfg(target_arch = "x86_64")]
        unsafe {
            use std::arch::x86_64::*;
            let mut out = SimdF32x4([0.0; 4]);
            let a = _mm_load_ps(left.0.as_ptr());
            let b = _mm_load_ps(right.0.as_ptr());
            _mm_store_ps(out.0.as_mut_ptr(), _mm_add_ps(a, b));
            out
        }
        #[cfg(not(any(target_arch = "aarch64", target_arch = "x86_64")))]
        {
            SimdF32x4([
                left.0[0] + right.0[0],
                left.0[1] + right.0[1],
                left.0[2] + right.0[2],
                left.0[3] + right.0[3],
            ])
        }
    }

    #[inline(always)]
    pub fn f32x4_subtract(left: SimdF32x4, right: SimdF32x4) -> SimdF32x4 {
        #[cfg(target_arch = "aarch64")]
        unsafe {
            use std::arch::aarch64::*;
            let mut out = SimdF32x4([0.0; 4]);
            let a = vld1q_f32(left.0.as_ptr());
            let b = vld1q_f32(right.0.as_ptr());
            vst1q_f32(out.0.as_mut_ptr(), vsubq_f32(a, b));
            out
        }
        #[cfg(target_arch = "x86_64")]
        unsafe {
            use std::arch::x86_64::*;
            let mut out = SimdF32x4([0.0; 4]);
            let a = _mm_load_ps(left.0.as_ptr());
            let b = _mm_load_ps(right.0.as_ptr());
            _mm_store_ps(out.0.as_mut_ptr(), _mm_sub_ps(a, b));
            out
        }
        #[cfg(not(any(target_arch = "aarch64", target_arch = "x86_64")))]
        {
            SimdF32x4([
                left.0[0] - right.0[0],
                left.0[1] - right.0[1],
                left.0[2] - right.0[2],
                left.0[3] - right.0[3],
            ])
        }
    }

    #[inline(always)]
    pub fn f32x4_multiply(left: SimdF32x4, right: SimdF32x4) -> SimdF32x4 {
        #[cfg(target_arch = "aarch64")]
        unsafe {
            use std::arch::aarch64::*;
            let mut out = SimdF32x4([0.0; 4]);
            let a = vld1q_f32(left.0.as_ptr());
            let b = vld1q_f32(right.0.as_ptr());
            vst1q_f32(out.0.as_mut_ptr(), vmulq_f32(a, b));
            out
        }
        #[cfg(target_arch = "x86_64")]
        unsafe {
            use std::arch::x86_64::*;
            let mut out = SimdF32x4([0.0; 4]);
            let a = _mm_load_ps(left.0.as_ptr());
            let b = _mm_load_ps(right.0.as_ptr());
            _mm_store_ps(out.0.as_mut_ptr(), _mm_mul_ps(a, b));
            out
        }
        #[cfg(not(any(target_arch = "aarch64", target_arch = "x86_64")))]
        {
            SimdF32x4([
                left.0[0] * right.0[0],
                left.0[1] * right.0[1],
                left.0[2] * right.0[2],
                left.0[3] * right.0[3],
            ])
        }
    }

    #[inline(always)]
    pub fn f32x4_divide(left: SimdF32x4, right: SimdF32x4) -> SimdF32x4 {
        #[cfg(target_arch = "aarch64")]
        unsafe {
            use std::arch::aarch64::*;
            let mut out = SimdF32x4([0.0; 4]);
            let a = vld1q_f32(left.0.as_ptr());
            let b = vld1q_f32(right.0.as_ptr());
            vst1q_f32(out.0.as_mut_ptr(), vdivq_f32(a, b));
            out
        }
        #[cfg(target_arch = "x86_64")]
        unsafe {
            use std::arch::x86_64::*;
            let mut out = SimdF32x4([0.0; 4]);
            let a = _mm_load_ps(left.0.as_ptr());
            let b = _mm_load_ps(right.0.as_ptr());
            _mm_store_ps(out.0.as_mut_ptr(), _mm_div_ps(a, b));
            out
        }
        #[cfg(not(any(target_arch = "aarch64", target_arch = "x86_64")))]
        {
            SimdF32x4([
                left.0[0] / right.0[0],
                left.0[1] / right.0[1],
                left.0[2] / right.0[2],
                left.0[3] / right.0[3],
            ])
        }
    }

    #[inline(always)]
    pub fn f32x4_fused_multiply_add(
        left: SimdF32x4,
        factor: SimdF32x4,
        addend: SimdF32x4,
    ) -> SimdF32x4 {
        #[cfg(target_arch = "aarch64")]
        unsafe {
            use std::arch::aarch64::*;
            let mut out = SimdF32x4([0.0; 4]);
            let a = vld1q_f32(left.0.as_ptr());
            let b = vld1q_f32(factor.0.as_ptr());
            let c = vld1q_f32(addend.0.as_ptr());
            vst1q_f32(out.0.as_mut_ptr(), vfmaq_f32(c, a, b));
            out
        }
        #[cfg(all(target_arch = "x86_64", target_feature = "fma"))]
        unsafe {
            use std::arch::x86_64::*;
            let mut out = SimdF32x4([0.0; 4]);
            let a = _mm_load_ps(left.0.as_ptr());
            let b = _mm_load_ps(factor.0.as_ptr());
            let c = _mm_load_ps(addend.0.as_ptr());
            _mm_store_ps(out.0.as_mut_ptr(), _mm_fmadd_ps(a, b, c));
            out
        }
        #[cfg(all(target_arch = "x86_64", not(target_feature = "fma")))]
        unsafe {
            use std::arch::x86_64::*;
            let mut out = SimdF32x4([0.0; 4]);
            let a = _mm_load_ps(left.0.as_ptr());
            let b = _mm_load_ps(factor.0.as_ptr());
            let c = _mm_load_ps(addend.0.as_ptr());
            _mm_store_ps(out.0.as_mut_ptr(), _mm_add_ps(_mm_mul_ps(a, b), c));
            out
        }
        #[cfg(not(any(target_arch = "aarch64", target_arch = "x86_64")))]
        {
            SimdF32x4([
                left.0[0].mul_add(factor.0[0], addend.0[0]),
                left.0[1].mul_add(factor.0[1], addend.0[1]),
                left.0[2].mul_add(factor.0[2], addend.0[2]),
                left.0[3].mul_add(factor.0[3], addend.0[3]),
            ])
        }
    }

    #[inline(always)]
    pub fn f32x4_minimum(left: SimdF32x4, right: SimdF32x4) -> SimdF32x4 {
        #[cfg(target_arch = "aarch64")]
        unsafe {
            use std::arch::aarch64::*;
            let mut out = SimdF32x4([0.0; 4]);
            let a = vld1q_f32(left.0.as_ptr());
            let b = vld1q_f32(right.0.as_ptr());
            vst1q_f32(out.0.as_mut_ptr(), vminq_f32(a, b));
            out
        }
        #[cfg(target_arch = "x86_64")]
        unsafe {
            use std::arch::x86_64::*;
            let mut out = SimdF32x4([0.0; 4]);
            let a = _mm_load_ps(left.0.as_ptr());
            let b = _mm_load_ps(right.0.as_ptr());
            _mm_store_ps(out.0.as_mut_ptr(), _mm_min_ps(a, b));
            out
        }
        #[cfg(not(any(target_arch = "aarch64", target_arch = "x86_64")))]
        {
            SimdF32x4([
                left.0[0].min(right.0[0]),
                left.0[1].min(right.0[1]),
                left.0[2].min(right.0[2]),
                left.0[3].min(right.0[3]),
            ])
        }
    }

    #[inline(always)]
    pub fn f32x4_maximum(left: SimdF32x4, right: SimdF32x4) -> SimdF32x4 {
        #[cfg(target_arch = "aarch64")]
        unsafe {
            use std::arch::aarch64::*;
            let mut out = SimdF32x4([0.0; 4]);
            let a = vld1q_f32(left.0.as_ptr());
            let b = vld1q_f32(right.0.as_ptr());
            vst1q_f32(out.0.as_mut_ptr(), vmaxq_f32(a, b));
            out
        }
        #[cfg(target_arch = "x86_64")]
        unsafe {
            use std::arch::x86_64::*;
            let mut out = SimdF32x4([0.0; 4]);
            let a = _mm_load_ps(left.0.as_ptr());
            let b = _mm_load_ps(right.0.as_ptr());
            _mm_store_ps(out.0.as_mut_ptr(), _mm_max_ps(a, b));
            out
        }
        #[cfg(not(any(target_arch = "aarch64", target_arch = "x86_64")))]
        {
            SimdF32x4([
                left.0[0].max(right.0[0]),
                left.0[1].max(right.0[1]),
                left.0[2].max(right.0[2]),
                left.0[3].max(right.0[3]),
            ])
        }
    }

    #[inline(always)]
    pub fn f32x4_horizontal_sum(vector: SimdF32x4) -> f64 {
        #[cfg(target_arch = "aarch64")]
        unsafe {
            use std::arch::aarch64::*;
            let a = vld1q_f32(vector.0.as_ptr());
            vaddvq_f32(a) as f64
        }
        #[cfg(not(target_arch = "aarch64"))]
        {
            ((vector.0[0] + vector.0[1]) + (vector.0[2] + vector.0[3])) as f64
        }
    }

    #[inline(always)]
    pub fn f32x4_dot(left: SimdF32x4, right: SimdF32x4) -> f64 {
        f32x4_horizontal_sum(f32x4_multiply(left, right))
    }

    #[inline(always)]
    pub fn f32x4_equal_mask(left: SimdF32x4, right: SimdF32x4) -> i64 {
        let mut mask = 0i64;
        for i in 0..4 {
            if left.0[i] == right.0[i] {
                mask |= 1i64 << i;
            }
        }
        mask
    }

    #[inline(always)]
    pub fn f32x4_greater_mask(left: SimdF32x4, right: SimdF32x4) -> i64 {
        let mut mask = 0i64;
        for i in 0..4 {
            if left.0[i] > right.0[i] {
                mask |= 1i64 << i;
            }
        }
        mask
    }

    #[inline(always)]
    pub fn f32x4_less_mask(left: SimdF32x4, right: SimdF32x4) -> i64 {
        let mut mask = 0i64;
        for i in 0..4 {
            if left.0[i] < right.0[i] {
                mask |= 1i64 << i;
            }
        }
        mask
    }

    // ---- f64x2 ----

    #[inline(always)]
    pub fn f64x2_splat(value: f64) -> SimdF64x2 {
        #[cfg(target_arch = "aarch64")]
        unsafe {
            use std::arch::aarch64::*;
            let mut out = SimdF64x2([0.0; 2]);
            vst1q_f64(out.0.as_mut_ptr(), vdupq_n_f64(value));
            out
        }
        #[cfg(target_arch = "x86_64")]
        unsafe {
            use std::arch::x86_64::*;
            let mut out = SimdF64x2([0.0; 2]);
            _mm_store_pd(out.0.as_mut_ptr(), _mm_set1_pd(value));
            out
        }
        #[cfg(not(any(target_arch = "aarch64", target_arch = "x86_64")))]
        {
            SimdF64x2([value, value])
        }
    }

    #[inline(always)]
    pub fn f64x2_from_lanes(lane_0: f64, lane_1: f64) -> SimdF64x2 {
        SimdF64x2([lane_0, lane_1])
    }

    #[inline(always)]
    pub fn f64x2_lane(vector: SimdF64x2, index: i64) -> f64 {
        if (0..2).contains(&index) {
            vector.0[index as usize]
        } else {
            0.0
        }
    }

    #[inline(always)]
    pub fn f64x2_with_lane(mut vector: SimdF64x2, index: i64, value: f64) -> SimdF64x2 {
        if (0..2).contains(&index) {
            vector.0[index as usize] = value;
        }
        vector
    }

    #[inline(always)]
    pub fn f64x2_add(left: SimdF64x2, right: SimdF64x2) -> SimdF64x2 {
        #[cfg(target_arch = "aarch64")]
        unsafe {
            use std::arch::aarch64::*;
            let mut out = SimdF64x2([0.0; 2]);
            let a = vld1q_f64(left.0.as_ptr());
            let b = vld1q_f64(right.0.as_ptr());
            vst1q_f64(out.0.as_mut_ptr(), vaddq_f64(a, b));
            out
        }
        #[cfg(target_arch = "x86_64")]
        unsafe {
            use std::arch::x86_64::*;
            let mut out = SimdF64x2([0.0; 2]);
            let a = _mm_load_pd(left.0.as_ptr());
            let b = _mm_load_pd(right.0.as_ptr());
            _mm_store_pd(out.0.as_mut_ptr(), _mm_add_pd(a, b));
            out
        }
        #[cfg(not(any(target_arch = "aarch64", target_arch = "x86_64")))]
        {
            SimdF64x2([left.0[0] + right.0[0], left.0[1] + right.0[1]])
        }
    }

    #[inline(always)]
    pub fn f64x2_subtract(left: SimdF64x2, right: SimdF64x2) -> SimdF64x2 {
        #[cfg(target_arch = "aarch64")]
        unsafe {
            use std::arch::aarch64::*;
            let mut out = SimdF64x2([0.0; 2]);
            let a = vld1q_f64(left.0.as_ptr());
            let b = vld1q_f64(right.0.as_ptr());
            vst1q_f64(out.0.as_mut_ptr(), vsubq_f64(a, b));
            out
        }
        #[cfg(target_arch = "x86_64")]
        unsafe {
            use std::arch::x86_64::*;
            let mut out = SimdF64x2([0.0; 2]);
            let a = _mm_load_pd(left.0.as_ptr());
            let b = _mm_load_pd(right.0.as_ptr());
            _mm_store_pd(out.0.as_mut_ptr(), _mm_sub_pd(a, b));
            out
        }
        #[cfg(not(any(target_arch = "aarch64", target_arch = "x86_64")))]
        {
            SimdF64x2([left.0[0] - right.0[0], left.0[1] - right.0[1]])
        }
    }

    #[inline(always)]
    pub fn f64x2_multiply(left: SimdF64x2, right: SimdF64x2) -> SimdF64x2 {
        #[cfg(target_arch = "aarch64")]
        unsafe {
            use std::arch::aarch64::*;
            let mut out = SimdF64x2([0.0; 2]);
            let a = vld1q_f64(left.0.as_ptr());
            let b = vld1q_f64(right.0.as_ptr());
            vst1q_f64(out.0.as_mut_ptr(), vmulq_f64(a, b));
            out
        }
        #[cfg(target_arch = "x86_64")]
        unsafe {
            use std::arch::x86_64::*;
            let mut out = SimdF64x2([0.0; 2]);
            let a = _mm_load_pd(left.0.as_ptr());
            let b = _mm_load_pd(right.0.as_ptr());
            _mm_store_pd(out.0.as_mut_ptr(), _mm_mul_pd(a, b));
            out
        }
        #[cfg(not(any(target_arch = "aarch64", target_arch = "x86_64")))]
        {
            SimdF64x2([left.0[0] * right.0[0], left.0[1] * right.0[1]])
        }
    }

    #[inline(always)]
    pub fn f64x2_divide(left: SimdF64x2, right: SimdF64x2) -> SimdF64x2 {
        #[cfg(target_arch = "aarch64")]
        unsafe {
            use std::arch::aarch64::*;
            let mut out = SimdF64x2([0.0; 2]);
            let a = vld1q_f64(left.0.as_ptr());
            let b = vld1q_f64(right.0.as_ptr());
            vst1q_f64(out.0.as_mut_ptr(), vdivq_f64(a, b));
            out
        }
        #[cfg(target_arch = "x86_64")]
        unsafe {
            use std::arch::x86_64::*;
            let mut out = SimdF64x2([0.0; 2]);
            let a = _mm_load_pd(left.0.as_ptr());
            let b = _mm_load_pd(right.0.as_ptr());
            _mm_store_pd(out.0.as_mut_ptr(), _mm_div_pd(a, b));
            out
        }
        #[cfg(not(any(target_arch = "aarch64", target_arch = "x86_64")))]
        {
            SimdF64x2([left.0[0] / right.0[0], left.0[1] / right.0[1]])
        }
    }

    #[inline(always)]
    pub fn f64x2_fused_multiply_add(
        left: SimdF64x2,
        factor: SimdF64x2,
        addend: SimdF64x2,
    ) -> SimdF64x2 {
        #[cfg(target_arch = "aarch64")]
        unsafe {
            use std::arch::aarch64::*;
            let mut out = SimdF64x2([0.0; 2]);
            let a = vld1q_f64(left.0.as_ptr());
            let b = vld1q_f64(factor.0.as_ptr());
            let c = vld1q_f64(addend.0.as_ptr());
            vst1q_f64(out.0.as_mut_ptr(), vfmaq_f64(c, a, b));
            out
        }
        #[cfg(all(target_arch = "x86_64", target_feature = "fma"))]
        unsafe {
            use std::arch::x86_64::*;
            let mut out = SimdF64x2([0.0; 2]);
            let a = _mm_load_pd(left.0.as_ptr());
            let b = _mm_load_pd(factor.0.as_ptr());
            let c = _mm_load_pd(addend.0.as_ptr());
            _mm_store_pd(out.0.as_mut_ptr(), _mm_fmadd_pd(a, b, c));
            out
        }
        #[cfg(all(target_arch = "x86_64", not(target_feature = "fma")))]
        unsafe {
            use std::arch::x86_64::*;
            let mut out = SimdF64x2([0.0; 2]);
            let a = _mm_load_pd(left.0.as_ptr());
            let b = _mm_load_pd(factor.0.as_ptr());
            let c = _mm_load_pd(addend.0.as_ptr());
            _mm_store_pd(out.0.as_mut_ptr(), _mm_add_pd(_mm_mul_pd(a, b), c));
            out
        }
        #[cfg(not(any(target_arch = "aarch64", target_arch = "x86_64")))]
        {
            SimdF64x2([
                left.0[0].mul_add(factor.0[0], addend.0[0]),
                left.0[1].mul_add(factor.0[1], addend.0[1]),
            ])
        }
    }

    #[inline(always)]
    pub fn f64x2_minimum(left: SimdF64x2, right: SimdF64x2) -> SimdF64x2 {
        #[cfg(target_arch = "aarch64")]
        unsafe {
            use std::arch::aarch64::*;
            let mut out = SimdF64x2([0.0; 2]);
            let a = vld1q_f64(left.0.as_ptr());
            let b = vld1q_f64(right.0.as_ptr());
            vst1q_f64(out.0.as_mut_ptr(), vminq_f64(a, b));
            out
        }
        #[cfg(target_arch = "x86_64")]
        unsafe {
            use std::arch::x86_64::*;
            let mut out = SimdF64x2([0.0; 2]);
            let a = _mm_load_pd(left.0.as_ptr());
            let b = _mm_load_pd(right.0.as_ptr());
            _mm_store_pd(out.0.as_mut_ptr(), _mm_min_pd(a, b));
            out
        }
        #[cfg(not(any(target_arch = "aarch64", target_arch = "x86_64")))]
        {
            SimdF64x2([left.0[0].min(right.0[0]), left.0[1].min(right.0[1])])
        }
    }

    #[inline(always)]
    pub fn f64x2_maximum(left: SimdF64x2, right: SimdF64x2) -> SimdF64x2 {
        #[cfg(target_arch = "aarch64")]
        unsafe {
            use std::arch::aarch64::*;
            let mut out = SimdF64x2([0.0; 2]);
            let a = vld1q_f64(left.0.as_ptr());
            let b = vld1q_f64(right.0.as_ptr());
            vst1q_f64(out.0.as_mut_ptr(), vmaxq_f64(a, b));
            out
        }
        #[cfg(target_arch = "x86_64")]
        unsafe {
            use std::arch::x86_64::*;
            let mut out = SimdF64x2([0.0; 2]);
            let a = _mm_load_pd(left.0.as_ptr());
            let b = _mm_load_pd(right.0.as_ptr());
            _mm_store_pd(out.0.as_mut_ptr(), _mm_max_pd(a, b));
            out
        }
        #[cfg(not(any(target_arch = "aarch64", target_arch = "x86_64")))]
        {
            SimdF64x2([left.0[0].max(right.0[0]), left.0[1].max(right.0[1])])
        }
    }

    #[inline(always)]
    pub fn f64x2_horizontal_sum(vector: SimdF64x2) -> f64 {
        #[cfg(target_arch = "aarch64")]
        unsafe {
            use std::arch::aarch64::*;
            vaddvq_f64(vld1q_f64(vector.0.as_ptr()))
        }
        #[cfg(not(target_arch = "aarch64"))]
        {
            vector.0[0] + vector.0[1]
        }
    }

    #[inline(always)]
    pub fn f64x2_dot(left: SimdF64x2, right: SimdF64x2) -> f64 {
        f64x2_horizontal_sum(f64x2_multiply(left, right))
    }

    #[inline(always)]
    pub fn f64x2_equal_mask(left: SimdF64x2, right: SimdF64x2) -> i64 {
        let mut mask = 0i64;
        if left.0[0] == right.0[0] {
            mask |= 1;
        }
        if left.0[1] == right.0[1] {
            mask |= 2;
        }
        mask
    }

    #[inline(always)]
    pub fn f64x2_greater_mask(left: SimdF64x2, right: SimdF64x2) -> i64 {
        let mut mask = 0i64;
        if left.0[0] > right.0[0] {
            mask |= 1;
        }
        if left.0[1] > right.0[1] {
            mask |= 2;
        }
        mask
    }

    #[inline(always)]
    pub fn f64x2_less_mask(left: SimdF64x2, right: SimdF64x2) -> i64 {
        let mut mask = 0i64;
        if left.0[0] < right.0[0] {
            mask |= 1;
        }
        if left.0[1] < right.0[1] {
            mask |= 2;
        }
        mask
    }

    // ---- i32x4 ----

    #[inline(always)]
    pub fn i32x4_splat(value: i64) -> SimdI32x4 {
        let lane = value as i32;
        #[cfg(target_arch = "aarch64")]
        unsafe {
            use std::arch::aarch64::*;
            let mut out = SimdI32x4([0; 4]);
            vst1q_s32(out.0.as_mut_ptr(), vdupq_n_s32(lane));
            out
        }
        #[cfg(target_arch = "x86_64")]
        unsafe {
            use std::arch::x86_64::*;
            let mut out = SimdI32x4([0; 4]);
            _mm_store_si128(out.0.as_mut_ptr() as *mut __m128i, _mm_set1_epi32(lane));
            out
        }
        #[cfg(not(any(target_arch = "aarch64", target_arch = "x86_64")))]
        {
            SimdI32x4([lane, lane, lane, lane])
        }
    }

    #[inline(always)]
    pub fn i32x4_from_lanes(lane_0: i64, lane_1: i64, lane_2: i64, lane_3: i64) -> SimdI32x4 {
        SimdI32x4([lane_0 as i32, lane_1 as i32, lane_2 as i32, lane_3 as i32])
    }

    #[inline(always)]
    pub fn i32x4_lane(vector: SimdI32x4, index: i64) -> i64 {
        if (0..4).contains(&index) {
            vector.0[index as usize] as i64
        } else {
            0
        }
    }

    #[inline(always)]
    pub fn i32x4_with_lane(mut vector: SimdI32x4, index: i64, value: i64) -> SimdI32x4 {
        if (0..4).contains(&index) {
            vector.0[index as usize] = value as i32;
        }
        vector
    }

    #[inline(always)]
    pub fn i32x4_add(left: SimdI32x4, right: SimdI32x4) -> SimdI32x4 {
        #[cfg(target_arch = "aarch64")]
        unsafe {
            use std::arch::aarch64::*;
            let mut out = SimdI32x4([0; 4]);
            let a = vld1q_s32(left.0.as_ptr());
            let b = vld1q_s32(right.0.as_ptr());
            vst1q_s32(out.0.as_mut_ptr(), vaddq_s32(a, b));
            out
        }
        #[cfg(target_arch = "x86_64")]
        unsafe {
            use std::arch::x86_64::*;
            let mut out = SimdI32x4([0; 4]);
            let a = _mm_load_si128(left.0.as_ptr() as *const __m128i);
            let b = _mm_load_si128(right.0.as_ptr() as *const __m128i);
            _mm_store_si128(out.0.as_mut_ptr() as *mut __m128i, _mm_add_epi32(a, b));
            out
        }
        #[cfg(not(any(target_arch = "aarch64", target_arch = "x86_64")))]
        {
            SimdI32x4([
                left.0[0].wrapping_add(right.0[0]),
                left.0[1].wrapping_add(right.0[1]),
                left.0[2].wrapping_add(right.0[2]),
                left.0[3].wrapping_add(right.0[3]),
            ])
        }
    }

    #[inline(always)]
    pub fn i32x4_subtract(left: SimdI32x4, right: SimdI32x4) -> SimdI32x4 {
        #[cfg(target_arch = "aarch64")]
        unsafe {
            use std::arch::aarch64::*;
            let mut out = SimdI32x4([0; 4]);
            let a = vld1q_s32(left.0.as_ptr());
            let b = vld1q_s32(right.0.as_ptr());
            vst1q_s32(out.0.as_mut_ptr(), vsubq_s32(a, b));
            out
        }
        #[cfg(target_arch = "x86_64")]
        unsafe {
            use std::arch::x86_64::*;
            let mut out = SimdI32x4([0; 4]);
            let a = _mm_load_si128(left.0.as_ptr() as *const __m128i);
            let b = _mm_load_si128(right.0.as_ptr() as *const __m128i);
            _mm_store_si128(out.0.as_mut_ptr() as *mut __m128i, _mm_sub_epi32(a, b));
            out
        }
        #[cfg(not(any(target_arch = "aarch64", target_arch = "x86_64")))]
        {
            SimdI32x4([
                left.0[0].wrapping_sub(right.0[0]),
                left.0[1].wrapping_sub(right.0[1]),
                left.0[2].wrapping_sub(right.0[2]),
                left.0[3].wrapping_sub(right.0[3]),
            ])
        }
    }

    #[inline(always)]
    pub fn i32x4_multiply(left: SimdI32x4, right: SimdI32x4) -> SimdI32x4 {
        #[cfg(target_arch = "aarch64")]
        unsafe {
            use std::arch::aarch64::*;
            let mut out = SimdI32x4([0; 4]);
            let a = vld1q_s32(left.0.as_ptr());
            let b = vld1q_s32(right.0.as_ptr());
            vst1q_s32(out.0.as_mut_ptr(), vmulq_s32(a, b));
            out
        }
        #[cfg(not(target_arch = "aarch64"))]
        {
            SimdI32x4([
                left.0[0].wrapping_mul(right.0[0]),
                left.0[1].wrapping_mul(right.0[1]),
                left.0[2].wrapping_mul(right.0[2]),
                left.0[3].wrapping_mul(right.0[3]),
            ])
        }
    }

    #[inline(always)]
    pub fn i32x4_divide(left: SimdI32x4, right: SimdI32x4) -> SimdI32x4 {
        let mut out = [0i32; 4];
        for i in 0..4 {
            out[i] = if right.0[i] == 0 {
                0
            } else {
                left.0[i].wrapping_div(right.0[i])
            };
        }
        SimdI32x4(out)
    }

    #[inline(always)]
    pub fn i32x4_fused_multiply_add(
        left: SimdI32x4,
        factor: SimdI32x4,
        addend: SimdI32x4,
    ) -> SimdI32x4 {
        #[cfg(target_arch = "aarch64")]
        unsafe {
            use std::arch::aarch64::*;
            let mut out = SimdI32x4([0; 4]);
            let a = vld1q_s32(left.0.as_ptr());
            let b = vld1q_s32(factor.0.as_ptr());
            let c = vld1q_s32(addend.0.as_ptr());
            vst1q_s32(out.0.as_mut_ptr(), vmlaq_s32(c, a, b));
            out
        }
        #[cfg(not(target_arch = "aarch64"))]
        {
            SimdI32x4([
                left.0[0].wrapping_mul(factor.0[0]).wrapping_add(addend.0[0]),
                left.0[1].wrapping_mul(factor.0[1]).wrapping_add(addend.0[1]),
                left.0[2].wrapping_mul(factor.0[2]).wrapping_add(addend.0[2]),
                left.0[3].wrapping_mul(factor.0[3]).wrapping_add(addend.0[3]),
            ])
        }
    }

    #[inline(always)]
    pub fn i32x4_minimum(left: SimdI32x4, right: SimdI32x4) -> SimdI32x4 {
        #[cfg(target_arch = "aarch64")]
        unsafe {
            use std::arch::aarch64::*;
            let mut out = SimdI32x4([0; 4]);
            let a = vld1q_s32(left.0.as_ptr());
            let b = vld1q_s32(right.0.as_ptr());
            vst1q_s32(out.0.as_mut_ptr(), vminq_s32(a, b));
            out
        }
        #[cfg(not(target_arch = "aarch64"))]
        {
            SimdI32x4([
                left.0[0].min(right.0[0]),
                left.0[1].min(right.0[1]),
                left.0[2].min(right.0[2]),
                left.0[3].min(right.0[3]),
            ])
        }
    }

    #[inline(always)]
    pub fn i32x4_maximum(left: SimdI32x4, right: SimdI32x4) -> SimdI32x4 {
        #[cfg(target_arch = "aarch64")]
        unsafe {
            use std::arch::aarch64::*;
            let mut out = SimdI32x4([0; 4]);
            let a = vld1q_s32(left.0.as_ptr());
            let b = vld1q_s32(right.0.as_ptr());
            vst1q_s32(out.0.as_mut_ptr(), vmaxq_s32(a, b));
            out
        }
        #[cfg(not(target_arch = "aarch64"))]
        {
            SimdI32x4([
                left.0[0].max(right.0[0]),
                left.0[1].max(right.0[1]),
                left.0[2].max(right.0[2]),
                left.0[3].max(right.0[3]),
            ])
        }
    }

    #[inline(always)]
    pub fn i32x4_horizontal_sum(vector: SimdI32x4) -> i64 {
        #[cfg(target_arch = "aarch64")]
        unsafe {
            use std::arch::aarch64::*;
            vaddvq_s32(vld1q_s32(vector.0.as_ptr())) as i64
        }
        #[cfg(not(target_arch = "aarch64"))]
        {
            (vector.0[0]
                .wrapping_add(vector.0[1])
                .wrapping_add(vector.0[2])
                .wrapping_add(vector.0[3])) as i64
        }
    }

    #[inline(always)]
    pub fn i32x4_dot(left: SimdI32x4, right: SimdI32x4) -> i64 {
        i32x4_horizontal_sum(i32x4_multiply(left, right))
    }

    #[inline(always)]
    pub fn i32x4_bit_and(left: SimdI32x4, right: SimdI32x4) -> SimdI32x4 {
        #[cfg(target_arch = "aarch64")]
        unsafe {
            use std::arch::aarch64::*;
            let mut out = SimdI32x4([0; 4]);
            let a = vld1q_s32(left.0.as_ptr());
            let b = vld1q_s32(right.0.as_ptr());
            vst1q_s32(out.0.as_mut_ptr(), vandq_s32(a, b));
            out
        }
        #[cfg(target_arch = "x86_64")]
        unsafe {
            use std::arch::x86_64::*;
            let mut out = SimdI32x4([0; 4]);
            let a = _mm_load_si128(left.0.as_ptr() as *const __m128i);
            let b = _mm_load_si128(right.0.as_ptr() as *const __m128i);
            _mm_store_si128(out.0.as_mut_ptr() as *mut __m128i, _mm_and_si128(a, b));
            out
        }
        #[cfg(not(any(target_arch = "aarch64", target_arch = "x86_64")))]
        {
            SimdI32x4([
                left.0[0] & right.0[0],
                left.0[1] & right.0[1],
                left.0[2] & right.0[2],
                left.0[3] & right.0[3],
            ])
        }
    }

    #[inline(always)]
    pub fn i32x4_bit_or(left: SimdI32x4, right: SimdI32x4) -> SimdI32x4 {
        #[cfg(target_arch = "aarch64")]
        unsafe {
            use std::arch::aarch64::*;
            let mut out = SimdI32x4([0; 4]);
            let a = vld1q_s32(left.0.as_ptr());
            let b = vld1q_s32(right.0.as_ptr());
            vst1q_s32(out.0.as_mut_ptr(), vorrq_s32(a, b));
            out
        }
        #[cfg(target_arch = "x86_64")]
        unsafe {
            use std::arch::x86_64::*;
            let mut out = SimdI32x4([0; 4]);
            let a = _mm_load_si128(left.0.as_ptr() as *const __m128i);
            let b = _mm_load_si128(right.0.as_ptr() as *const __m128i);
            _mm_store_si128(out.0.as_mut_ptr() as *mut __m128i, _mm_or_si128(a, b));
            out
        }
        #[cfg(not(any(target_arch = "aarch64", target_arch = "x86_64")))]
        {
            SimdI32x4([
                left.0[0] | right.0[0],
                left.0[1] | right.0[1],
                left.0[2] | right.0[2],
                left.0[3] | right.0[3],
            ])
        }
    }

    #[inline(always)]
    pub fn i32x4_bit_xor(left: SimdI32x4, right: SimdI32x4) -> SimdI32x4 {
        #[cfg(target_arch = "aarch64")]
        unsafe {
            use std::arch::aarch64::*;
            let mut out = SimdI32x4([0; 4]);
            let a = vld1q_s32(left.0.as_ptr());
            let b = vld1q_s32(right.0.as_ptr());
            vst1q_s32(out.0.as_mut_ptr(), veorq_s32(a, b));
            out
        }
        #[cfg(target_arch = "x86_64")]
        unsafe {
            use std::arch::x86_64::*;
            let mut out = SimdI32x4([0; 4]);
            let a = _mm_load_si128(left.0.as_ptr() as *const __m128i);
            let b = _mm_load_si128(right.0.as_ptr() as *const __m128i);
            _mm_store_si128(out.0.as_mut_ptr() as *mut __m128i, _mm_xor_si128(a, b));
            out
        }
        #[cfg(not(any(target_arch = "aarch64", target_arch = "x86_64")))]
        {
            SimdI32x4([
                left.0[0] ^ right.0[0],
                left.0[1] ^ right.0[1],
                left.0[2] ^ right.0[2],
                left.0[3] ^ right.0[3],
            ])
        }
    }

    #[inline(always)]
    pub fn i32x4_bit_not(vector: SimdI32x4) -> SimdI32x4 {
        #[cfg(target_arch = "aarch64")]
        unsafe {
            use std::arch::aarch64::*;
            let mut out = SimdI32x4([0; 4]);
            let a = vld1q_s32(vector.0.as_ptr());
            vst1q_s32(out.0.as_mut_ptr(), vmvnq_s32(a));
            out
        }
        #[cfg(not(target_arch = "aarch64"))]
        {
            SimdI32x4([!vector.0[0], !vector.0[1], !vector.0[2], !vector.0[3]])
        }
    }

    #[inline(always)]
    pub fn i32x4_equal_mask(left: SimdI32x4, right: SimdI32x4) -> i64 {
        let mut mask = 0i64;
        for i in 0..4 {
            if left.0[i] == right.0[i] {
                mask |= 1i64 << i;
            }
        }
        mask
    }

    #[inline(always)]
    pub fn i32x4_greater_mask(left: SimdI32x4, right: SimdI32x4) -> i64 {
        let mut mask = 0i64;
        for i in 0..4 {
            if left.0[i] > right.0[i] {
                mask |= 1i64 << i;
            }
        }
        mask
    }

    #[inline(always)]
    pub fn i32x4_less_mask(left: SimdI32x4, right: SimdI32x4) -> i64 {
        let mut mask = 0i64;
        for i in 0..4 {
            if left.0[i] < right.0[i] {
                mask |= 1i64 << i;
            }
        }
        mask
    }

    // ---- u8x16 ----

    #[inline(always)]
    pub fn u8x16_splat(value: i64) -> SimdU8x16 {
        let lane = (value & 255) as u8;
        #[cfg(target_arch = "aarch64")]
        unsafe {
            use std::arch::aarch64::*;
            let mut out = SimdU8x16([0; 16]);
            vst1q_u8(out.0.as_mut_ptr(), vdupq_n_u8(lane));
            out
        }
        #[cfg(target_arch = "x86_64")]
        unsafe {
            use std::arch::x86_64::*;
            let mut out = SimdU8x16([0; 16]);
            _mm_store_si128(out.0.as_mut_ptr() as *mut __m128i, _mm_set1_epi8(lane as i8));
            out
        }
        #[cfg(not(any(target_arch = "aarch64", target_arch = "x86_64")))]
        {
            SimdU8x16([lane; 16])
        }
    }

    #[inline(always)]
    pub fn u8x16_from_quads(quad_0: i64, quad_1: i64, quad_2: i64, quad_3: i64) -> SimdU8x16 {
        SimdU8x16([
            (quad_0 & 255) as u8,
            ((quad_0 >> 8) & 255) as u8,
            ((quad_0 >> 16) & 255) as u8,
            ((quad_0 >> 24) & 255) as u8,
            (quad_1 & 255) as u8,
            ((quad_1 >> 8) & 255) as u8,
            ((quad_1 >> 16) & 255) as u8,
            ((quad_1 >> 24) & 255) as u8,
            (quad_2 & 255) as u8,
            ((quad_2 >> 8) & 255) as u8,
            ((quad_2 >> 16) & 255) as u8,
            ((quad_2 >> 24) & 255) as u8,
            (quad_3 & 255) as u8,
            ((quad_3 >> 8) & 255) as u8,
            ((quad_3 >> 16) & 255) as u8,
            ((quad_3 >> 24) & 255) as u8,
        ])
    }

    #[inline(always)]
    pub fn u8x16_lane(vector: SimdU8x16, index: i64) -> i64 {
        if (0..16).contains(&index) {
            vector.0[index as usize] as i64
        } else {
            0
        }
    }

    #[inline(always)]
    pub fn u8x16_with_lane(mut vector: SimdU8x16, index: i64, value: i64) -> SimdU8x16 {
        if (0..16).contains(&index) {
            vector.0[index as usize] = (value & 255) as u8;
        }
        vector
    }

    #[inline(always)]
    pub fn u8x16_add(left: SimdU8x16, right: SimdU8x16) -> SimdU8x16 {
        #[cfg(target_arch = "aarch64")]
        unsafe {
            use std::arch::aarch64::*;
            let mut out = SimdU8x16([0; 16]);
            let a = vld1q_u8(left.0.as_ptr());
            let b = vld1q_u8(right.0.as_ptr());
            vst1q_u8(out.0.as_mut_ptr(), vaddq_u8(a, b));
            out
        }
        #[cfg(target_arch = "x86_64")]
        unsafe {
            use std::arch::x86_64::*;
            let mut out = SimdU8x16([0; 16]);
            let a = _mm_load_si128(left.0.as_ptr() as *const __m128i);
            let b = _mm_load_si128(right.0.as_ptr() as *const __m128i);
            _mm_store_si128(out.0.as_mut_ptr() as *mut __m128i, _mm_add_epi8(a, b));
            out
        }
        #[cfg(not(any(target_arch = "aarch64", target_arch = "x86_64")))]
        {
            let mut out = [0u8; 16];
            for i in 0..16 {
                out[i] = left.0[i].wrapping_add(right.0[i]);
            }
            SimdU8x16(out)
        }
    }

    #[inline(always)]
    pub fn u8x16_subtract(left: SimdU8x16, right: SimdU8x16) -> SimdU8x16 {
        #[cfg(target_arch = "aarch64")]
        unsafe {
            use std::arch::aarch64::*;
            let mut out = SimdU8x16([0; 16]);
            let a = vld1q_u8(left.0.as_ptr());
            let b = vld1q_u8(right.0.as_ptr());
            vst1q_u8(out.0.as_mut_ptr(), vsubq_u8(a, b));
            out
        }
        #[cfg(target_arch = "x86_64")]
        unsafe {
            use std::arch::x86_64::*;
            let mut out = SimdU8x16([0; 16]);
            let a = _mm_load_si128(left.0.as_ptr() as *const __m128i);
            let b = _mm_load_si128(right.0.as_ptr() as *const __m128i);
            _mm_store_si128(out.0.as_mut_ptr() as *mut __m128i, _mm_sub_epi8(a, b));
            out
        }
        #[cfg(not(any(target_arch = "aarch64", target_arch = "x86_64")))]
        {
            let mut out = [0u8; 16];
            for i in 0..16 {
                out[i] = left.0[i].wrapping_sub(right.0[i]);
            }
            SimdU8x16(out)
        }
    }

    #[inline(always)]
    pub fn u8x16_multiply(left: SimdU8x16, right: SimdU8x16) -> SimdU8x16 {
        #[cfg(target_arch = "aarch64")]
        unsafe {
            use std::arch::aarch64::*;
            let mut out = SimdU8x16([0; 16]);
            let a = vld1q_u8(left.0.as_ptr());
            let b = vld1q_u8(right.0.as_ptr());
            vst1q_u8(out.0.as_mut_ptr(), vmulq_u8(a, b));
            out
        }
        #[cfg(not(target_arch = "aarch64"))]
        {
            let mut out = [0u8; 16];
            for i in 0..16 {
                out[i] = left.0[i].wrapping_mul(right.0[i]);
            }
            SimdU8x16(out)
        }
    }

    #[inline(always)]
    pub fn u8x16_minimum(left: SimdU8x16, right: SimdU8x16) -> SimdU8x16 {
        #[cfg(target_arch = "aarch64")]
        unsafe {
            use std::arch::aarch64::*;
            let mut out = SimdU8x16([0; 16]);
            let a = vld1q_u8(left.0.as_ptr());
            let b = vld1q_u8(right.0.as_ptr());
            vst1q_u8(out.0.as_mut_ptr(), vminq_u8(a, b));
            out
        }
        #[cfg(target_arch = "x86_64")]
        unsafe {
            use std::arch::x86_64::*;
            let mut out = SimdU8x16([0; 16]);
            let a = _mm_load_si128(left.0.as_ptr() as *const __m128i);
            let b = _mm_load_si128(right.0.as_ptr() as *const __m128i);
            _mm_store_si128(out.0.as_mut_ptr() as *mut __m128i, _mm_min_epu8(a, b));
            out
        }
        #[cfg(not(any(target_arch = "aarch64", target_arch = "x86_64")))]
        {
            let mut out = [0u8; 16];
            for i in 0..16 {
                out[i] = left.0[i].min(right.0[i]);
            }
            SimdU8x16(out)
        }
    }

    #[inline(always)]
    pub fn u8x16_maximum(left: SimdU8x16, right: SimdU8x16) -> SimdU8x16 {
        #[cfg(target_arch = "aarch64")]
        unsafe {
            use std::arch::aarch64::*;
            let mut out = SimdU8x16([0; 16]);
            let a = vld1q_u8(left.0.as_ptr());
            let b = vld1q_u8(right.0.as_ptr());
            vst1q_u8(out.0.as_mut_ptr(), vmaxq_u8(a, b));
            out
        }
        #[cfg(target_arch = "x86_64")]
        unsafe {
            use std::arch::x86_64::*;
            let mut out = SimdU8x16([0; 16]);
            let a = _mm_load_si128(left.0.as_ptr() as *const __m128i);
            let b = _mm_load_si128(right.0.as_ptr() as *const __m128i);
            _mm_store_si128(out.0.as_mut_ptr() as *mut __m128i, _mm_max_epu8(a, b));
            out
        }
        #[cfg(not(any(target_arch = "aarch64", target_arch = "x86_64")))]
        {
            let mut out = [0u8; 16];
            for i in 0..16 {
                out[i] = left.0[i].max(right.0[i]);
            }
            SimdU8x16(out)
        }
    }

    #[inline(always)]
    pub fn u8x16_horizontal_sum(vector: SimdU8x16) -> i64 {
        let mut total = 0i64;
        for i in 0..16 {
            total += vector.0[i] as i64;
        }
        total
    }

    #[inline(always)]
    pub fn u8x16_bit_and(left: SimdU8x16, right: SimdU8x16) -> SimdU8x16 {
        #[cfg(target_arch = "aarch64")]
        unsafe {
            use std::arch::aarch64::*;
            let mut out = SimdU8x16([0; 16]);
            let a = vld1q_u8(left.0.as_ptr());
            let b = vld1q_u8(right.0.as_ptr());
            vst1q_u8(out.0.as_mut_ptr(), vandq_u8(a, b));
            out
        }
        #[cfg(target_arch = "x86_64")]
        unsafe {
            use std::arch::x86_64::*;
            let mut out = SimdU8x16([0; 16]);
            let a = _mm_load_si128(left.0.as_ptr() as *const __m128i);
            let b = _mm_load_si128(right.0.as_ptr() as *const __m128i);
            _mm_store_si128(out.0.as_mut_ptr() as *mut __m128i, _mm_and_si128(a, b));
            out
        }
        #[cfg(not(any(target_arch = "aarch64", target_arch = "x86_64")))]
        {
            let mut out = [0u8; 16];
            for i in 0..16 {
                out[i] = left.0[i] & right.0[i];
            }
            SimdU8x16(out)
        }
    }

    #[inline(always)]
    pub fn u8x16_bit_or(left: SimdU8x16, right: SimdU8x16) -> SimdU8x16 {
        #[cfg(target_arch = "aarch64")]
        unsafe {
            use std::arch::aarch64::*;
            let mut out = SimdU8x16([0; 16]);
            let a = vld1q_u8(left.0.as_ptr());
            let b = vld1q_u8(right.0.as_ptr());
            vst1q_u8(out.0.as_mut_ptr(), vorrq_u8(a, b));
            out
        }
        #[cfg(target_arch = "x86_64")]
        unsafe {
            use std::arch::x86_64::*;
            let mut out = SimdU8x16([0; 16]);
            let a = _mm_load_si128(left.0.as_ptr() as *const __m128i);
            let b = _mm_load_si128(right.0.as_ptr() as *const __m128i);
            _mm_store_si128(out.0.as_mut_ptr() as *mut __m128i, _mm_or_si128(a, b));
            out
        }
        #[cfg(not(any(target_arch = "aarch64", target_arch = "x86_64")))]
        {
            let mut out = [0u8; 16];
            for i in 0..16 {
                out[i] = left.0[i] | right.0[i];
            }
            SimdU8x16(out)
        }
    }

    #[inline(always)]
    pub fn u8x16_bit_xor(left: SimdU8x16, right: SimdU8x16) -> SimdU8x16 {
        #[cfg(target_arch = "aarch64")]
        unsafe {
            use std::arch::aarch64::*;
            let mut out = SimdU8x16([0; 16]);
            let a = vld1q_u8(left.0.as_ptr());
            let b = vld1q_u8(right.0.as_ptr());
            vst1q_u8(out.0.as_mut_ptr(), veorq_u8(a, b));
            out
        }
        #[cfg(target_arch = "x86_64")]
        unsafe {
            use std::arch::x86_64::*;
            let mut out = SimdU8x16([0; 16]);
            let a = _mm_load_si128(left.0.as_ptr() as *const __m128i);
            let b = _mm_load_si128(right.0.as_ptr() as *const __m128i);
            _mm_store_si128(out.0.as_mut_ptr() as *mut __m128i, _mm_xor_si128(a, b));
            out
        }
        #[cfg(not(any(target_arch = "aarch64", target_arch = "x86_64")))]
        {
            let mut out = [0u8; 16];
            for i in 0..16 {
                out[i] = left.0[i] ^ right.0[i];
            }
            SimdU8x16(out)
        }
    }

    #[inline(always)]
    pub fn u8x16_bit_not(vector: SimdU8x16) -> SimdU8x16 {
        #[cfg(target_arch = "aarch64")]
        unsafe {
            use std::arch::aarch64::*;
            let mut out = SimdU8x16([0; 16]);
            let a = vld1q_u8(vector.0.as_ptr());
            vst1q_u8(out.0.as_mut_ptr(), vmvnq_u8(a));
            out
        }
        #[cfg(not(target_arch = "aarch64"))]
        {
            let mut out = [0u8; 16];
            for i in 0..16 {
                out[i] = !vector.0[i];
            }
            SimdU8x16(out)
        }
    }

    #[inline(always)]
    pub fn u8x16_equal_mask(left: SimdU8x16, right: SimdU8x16) -> i64 {
        #[cfg(target_arch = "x86_64")]
        unsafe {
            use std::arch::x86_64::*;
            let a = _mm_load_si128(left.0.as_ptr() as *const __m128i);
            let b = _mm_load_si128(right.0.as_ptr() as *const __m128i);
            (_mm_movemask_epi8(_mm_cmpeq_epi8(a, b)) as u32) as i64
        }
        #[cfg(not(target_arch = "x86_64"))]
        {
            let mut mask = 0i64;
            for i in 0..16 {
                if left.0[i] == right.0[i] {
                    mask |= 1i64 << i;
                }
            }
            mask
        }
    }

    #[inline(always)]
    pub fn u8x16_greater_mask(left: SimdU8x16, right: SimdU8x16) -> i64 {
        let mut mask = 0i64;
        for i in 0..16 {
            if left.0[i] > right.0[i] {
                mask |= 1i64 << i;
            }
        }
        mask
    }

    #[inline(always)]
    pub fn u8x16_less_mask(left: SimdU8x16, right: SimdU8x16) -> i64 {
        let mut mask = 0i64;
        for i in 0..16 {
            if left.0[i] < right.0[i] {
                mask |= 1i64 << i;
            }
        }
        mask
    }
}
