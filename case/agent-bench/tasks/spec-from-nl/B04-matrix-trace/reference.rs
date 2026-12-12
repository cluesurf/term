pub fn matrix_trace(rows: &[Vec<i64>]) -> i64 {
    let mut total = 0;
    for (index, row) in rows.iter().enumerate() {
        if index >= row.len() {
            return total;
        }
        total += row[index];
    }
    total
}
