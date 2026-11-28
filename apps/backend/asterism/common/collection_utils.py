from collections.abc import Sequence
from typing import Callable


def index_of[T](
    items: Sequence[T],
    match: Callable[[T], bool],
    reverse: bool = False,
) -> int:
    """Find the index of the first item in a sequence that matches a condition.

    Args:
        items: The sequence of items to search through.
        match: Predicate called with each item; returns True when the item matches.
        reverse: When True, search from the end of the sequence toward the start.

    Returns:
        The index of the first matching item, or -1 if no item matches.
    """
    start: int = 0
    stop: int = len(items)
    step: int = 1
    if reverse:
        start = len(items) - 1
        stop = -1
        step = -1
    for i in range(start, stop, step):
        item = items[i]
        if match(item):
            return i
    return -1
