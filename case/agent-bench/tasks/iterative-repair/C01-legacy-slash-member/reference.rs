pub struct Account {
    pub name: String,
    pub role: String,
}

pub fn describe_account(user: &Account) -> String {
    format!("{} ({})", user.name, user.role)
}
