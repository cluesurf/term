from dataclasses import dataclass

@dataclass(frozen=True)
class Ok:
    value: int

@dataclass(frozen=True)
class Failed:
    reason: str

Outcome = Ok | Failed

def require_positive(value: int) -> Outcome:
    return Ok(value) if value > 0 else Failed("must be positive")

def scale_outcome(input_value: Outcome, factor: int) -> Outcome:
    match input_value:
        case Ok(value):
            return Ok(value * factor)
        case Failed() as error:
            return error

def divide_outcome(input_value: Outcome, divisor: int) -> Outcome:
    match input_value:
        case Ok(value):
            return Ok(value // divisor) if divisor > 0 else Failed("invalid divisor")
        case Failed() as error:
            return error
