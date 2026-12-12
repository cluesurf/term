mod reference;
use reference::count_csv_fields;

fn main() {
    assert_eq!(count_csv_fields(""), 0);
    assert_eq!(count_csv_fields("alpha,beta,gamma"), 3);
    assert_eq!(count_csv_fields("\"a,b\",c,\"d\"\"e,f\""), 3);
    assert_eq!(count_csv_fields(","), 2);
    println!("PASS");
}
