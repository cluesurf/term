pub enum SqlParam {
    Text(String),
    Number(i64),
}

pub struct PreparedQuery {
    pub statement: &'static str,
    pub parameters: Vec<SqlParam>,
}

pub fn find_account_query(handle: &str) -> PreparedQuery {
    PreparedQuery {
        statement: "SELECT id FROM accounts WHERE handle = ?",
        parameters: vec![SqlParam::Text(handle.to_string())],
    }
}
