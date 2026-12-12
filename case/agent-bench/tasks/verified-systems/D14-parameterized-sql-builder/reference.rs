pub enum SqlParam {
    Text(String),
    Number(i64),
}

pub struct BoundStatement {
    pub template: &'static str,
    pub values: Vec<SqlParam>,
}

pub enum AccountFilter {
    ByHandle(String),
    ByMinimumScore(i64),
    ByHandleAndScore { handle: String, minimum_score: i64 },
}

pub fn compile_account_query(filter: AccountFilter) -> BoundStatement {
    match filter {
        AccountFilter::ByHandle(handle) => BoundStatement {
            template: "SELECT id, handle FROM accounts WHERE handle = ?",
            values: vec![SqlParam::Text(handle)],
        },
        AccountFilter::ByMinimumScore(score) => BoundStatement {
            template: "SELECT id, handle FROM accounts WHERE score >= ?",
            values: vec![SqlParam::Number(score)],
        },
        AccountFilter::ByHandleAndScore { handle, minimum_score } => BoundStatement {
            template: "SELECT id, handle FROM accounts WHERE handle = ? AND score >= ?",
            values: vec![SqlParam::Text(handle), SqlParam::Number(minimum_score)],
        },
    }
}
