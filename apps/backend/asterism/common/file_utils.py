import os
import re
import stat
from pathlib import Path


def calculate_directory_size(root: Path) -> int:
    """Recursively total the byte size of regular files under *root*.

    Symlinks are skipped entirely (directory links are not followed), and files
    that disappear or become unreadable while walking are ignored rather than
    aborting the walk. One ``lstat`` per file, so it stays cheap on large trees.

    Args:
        root: Directory to measure. If it does not exist or is not a directory, 0 is returned.

    Returns:
        Total size in bytes of all regular (non-symlink) files under *root*.
    """
    if not root.is_dir():
        return 0
    total = 0
    for directory, _, files in os.walk(root):
        for name in files:
            try:
                info = os.lstat(os.path.join(directory, name))
            except OSError:
                continue
            if stat.S_ISREG(info.st_mode):
                total += info.st_size
    return total


_UNSAFE_NAME_CHARACTERS = re.compile(r'[\x00-\x1f\x7f/\\:*?"<>|]+')


def safe_file_name(text: str, fallback: str, max_length: int) -> str:
    """One path segment from *text*: no separators, control characters or leading dots.

    Runs of unsafe characters and whitespace become one space, and the result is
    cut to *max_length* characters without a trailing dot or space. Returns
    *fallback* when nothing is left.
    """
    name = _UNSAFE_NAME_CHARACTERS.sub(" ", text)
    name = " ".join(name.split()).lstrip(".").strip()[:max_length].rstrip(". ")
    return name or fallback
