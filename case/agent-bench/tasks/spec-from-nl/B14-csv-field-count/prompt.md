# B14: CSV Line Field Counter

Implement `count-csv-fields` (TypeScript: `countCsvFields`, Rust: `count_csv_fields`) taking a single CSV line string and returning the number of fields it contains.

Requirements:
- An empty string returns `0`.
- Commas outside double-quoted regions separate fields (so `"a,b,c"` has `3` fields, and `","` has `2` empty fields).
- Commas inside `"..."` quoted fields do not split fields.
- Inside a quoted field, doubled quotes `""` represent an escaped literal quote and do not close the quoted field.
