pub struct ShareSplit {
    pub per_member: i64,
    pub leftover: i64,
}

pub fn allocate_shares(total: i64, members: i64) -> ShareSplit {
    assert!(total >= 0 && members > 0, "invalid share inputs");
    ShareSplit {
        per_member: total / members,
        leftover: total % members,
    }
}
