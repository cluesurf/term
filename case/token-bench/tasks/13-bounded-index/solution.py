def element_at(items: list[int], index: int) -> int:
    if index < 0 or index >= len(items):
        raise IndexError("index out of bounds")
    return items[index]

def safe_element_at(items: list[int], index: int, fallback: int) -> int:
    if 0 <= index < len(items):
        return element_at(items, index)
    return fallback
