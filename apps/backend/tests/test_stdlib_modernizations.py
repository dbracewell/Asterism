"""US-127.3: thumbnails and file enums after moving to stdlib/Pillow helpers."""

import base64
import io

from asterism.common.images import generate_thumbnail
from asterism.domains.files.models import FileContentStatus, FileKind, FileOrigin
from PIL import Image


def png(width: int, height: int) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", (width, height), "red").save(buffer, format="png")
    return buffer.getvalue()


def thumbnail_size(content: bytes) -> tuple[int, int]:
    url = generate_thumbnail(content)
    assert url is not None and url.startswith("data:image/jpeg;base64,")
    with Image.open(io.BytesIO(base64.b64decode(url.split(",", 1)[1]))) as image:
        return image.size


def test_a_large_image_shrinks_to_128_px_on_its_longest_side():
    assert thumbnail_size(png(1024, 512)) == (128, 64)
    assert thumbnail_size(png(300, 900)) == (43, 128)


def test_a_small_image_is_not_enlarged():
    assert thumbnail_size(png(40, 20)) == (40, 20)


def test_file_enums_format_as_their_stored_values():
    for member in (*FileKind, *FileContentStatus, *FileOrigin):
        assert str(member) == f"{member}" == member.value
