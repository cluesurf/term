pub enum Expression {
    Literal(i64),
    Negate(Box<Expression>),
    Addition(Box<Expression>, Box<Expression>),
    Product(Box<Expression>, Box<Expression>),
}

pub fn evaluate_expression(node: &Expression) -> i64 {
    match node {
        Expression::Literal(value) => *value,
        Expression::Negate(inner) => -evaluate_expression(inner),
        Expression::Addition(left, right) => evaluate_expression(left) + evaluate_expression(right),
        Expression::Product(left, right) => evaluate_expression(left) * evaluate_expression(right),
    }
}
