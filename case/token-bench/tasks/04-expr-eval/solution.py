from dataclasses import dataclass

@dataclass(frozen=True)
class Literal:
    value: int

@dataclass(frozen=True)
class Negate:
    inner: "Expression"

@dataclass(frozen=True)
class Addition:
    left: "Expression"
    right: "Expression"

@dataclass(frozen=True)
class Product:
    left: "Expression"
    right: "Expression"

Expression = Literal | Negate | Addition | Product

def evaluate_expression(node: Expression) -> int:
    match node:
        case Literal(value):
            return value
        case Negate(inner):
            return -evaluate_expression(inner)
        case Addition(left, right):
            return evaluate_expression(left) + evaluate_expression(right)
        case Product(left, right):
            return evaluate_expression(left) * evaluate_expression(right)
