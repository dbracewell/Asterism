"""Streaming hash helpers for filesystem-backed artifacts."""

import asyncio
import hashlib
from pathlib import Path


def sha256_file(path: Path) -> str:
    """Return a SHA-256 digest without loading the complete file into memory (``hashlib.file_digest`` streams it).

    Args:
        path: Path to an existing, readable file.

    Returns:
        The lowercase hexadecimal SHA-256 digest of the file's contents.
    """
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


async def sha256_bytes(content: bytes) -> str:
    """Return the SHA-256 digest of in-memory bytes, computed off the event loop.

    ``hashlib`` releases the GIL for large inputs, so other requests keep
    running while a large upload is hashed.

    Args:
        content: Bytes to hash.

    Returns:
        The lowercase hexadecimal SHA-256 digest.
    """
    return await asyncio.to_thread(lambda: hashlib.sha256(content).hexdigest())
