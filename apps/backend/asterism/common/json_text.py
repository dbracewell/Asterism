"""Reading JSON that a language model wrote inside a free-text reply."""

import json
from typing import Any


def outermost_json_object(raw: str) -> Any | None:
    """Parse the text from the first ``{`` to the last ``}`` in *raw*.

    Tolerates prose or code fences around the object. Returns ``None`` when
    there is no such span or it isn't valid JSON; callers raise their own error.
    The result is untrusted: check its shape before use.
    """
    start, end = raw.find("{"), raw.rfind("}")
    if start < 0 or end <= start:
        return None
    try:
        return json.loads(raw[start : end + 1])
    except json.JSONDecodeError:
        return None
