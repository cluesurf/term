def sum_even(items: list[int]) -> int:
    total = 0
    for item in items:
        if item % 2 == 0:
            total += item
    return total
