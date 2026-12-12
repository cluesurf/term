pub fn merge_sorted(left: &[i64], right: &[i64]) -> Vec<i64> {
    let mut output = Vec::with_capacity(left.len() + right.len());
    let mut left_index = 0;
    let mut right_index = 0;
    while left_index < left.len() && right_index < right.len() {
        if left[left_index] <= right[right_index] {
            output.push(left[left_index]);
            left_index += 1;
        } else {
            output.push(right[right_index]);
            right_index += 1;
        }
    }
    output.extend_from_slice(&left[left_index..]);
    output.extend_from_slice(&right[right_index..]);
    output
}
