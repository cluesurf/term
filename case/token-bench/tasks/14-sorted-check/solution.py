def is_sorted(items: list[int]) -> bool:
    for index in range(len(items) - 1):
        if items[index] > items[index + 1]:
            return False
    return True
