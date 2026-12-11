def clamp_upper(value: int, ceiling: int) -> int:
    return ceiling if value > ceiling else value
