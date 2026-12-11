def binary_search(items: list[int], target: int) -> int:
    lower = 0
    upper = len(items) - 1
    while lower <= upper:
        middle = (lower + upper) // 2
        current = items[middle]
        if current == target:
            return middle
        if current < target:
            lower = middle + 1
        else:
            upper = middle - 1
    return -1
