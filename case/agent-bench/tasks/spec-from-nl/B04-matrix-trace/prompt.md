# B04: Matrix Main-Diagonal Trace

Implement `matrix-trace` (TypeScript: `matrixTrace`, Rust: `matrix_trace`) taking a square matrix of integers represented as a list of rows (`list` of `list` of `number`) and returning the sum of its main diagonal entries `matrix[i][i]`.

Requirements:
- An empty matrix returns `0`.
- If a row has fewer entries than its row index + 1, stop summing at the shortest valid diagonal extent.
