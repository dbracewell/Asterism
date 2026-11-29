"""Image decoding and thumbnail generation helpers."""

import base64
import io

from PIL import Image, ImageOps, UnidentifiedImageError

# Upper bound on pixels we are willing to decode; larger images are rejected
# rather than risking a decompression-bomb DoS. Also enforced on Pillow itself.
MAX_THUMBNAIL_IMAGE_PIXELS = 25_000_000
Image.MAX_IMAGE_PIXELS = MAX_THUMBNAIL_IMAGE_PIXELS


def is_decodable_image(content: bytes) -> bool:
    """Whether *content* decodes fully as an image within the pixel cap.

    Decoding the pixels, not only the header, catches a file that was cut off.
    """
    try:
        with Image.open(io.BytesIO(content)) as img:
            width, height = img.size
            if width <= 0 or height <= 0 or width * height > MAX_THUMBNAIL_IMAGE_PIXELS:
                return False
            img.load()
            return True
    except (UnidentifiedImageError, Image.DecompressionBombError, OSError, ValueError, SyntaxError):
        return False


def generate_thumbnail(content: bytes) -> str | None:
    """Render *content* as a downscaled JPEG thumbnail data URL.

    The image is EXIF-rotated, converted to RGB, and resized so its longest
    side is at most 128 px while preserving the aspect ratio; smaller images are
    not enlarged.

    Args:
        content: Raw image bytes in any format Pillow can decode.

    Returns:
        A ``data:image/jpeg;base64,...`` data URL for the thumbnail, or None when
        the input is not a decodable image, exceeds the pixel cap, or fails to encode.
    """
    try:
        with Image.open(io.BytesIO(content)) as img:
            orig_w, orig_h = img.size
            if orig_w <= 0 or orig_h <= 0 or orig_w * orig_h > MAX_THUMBNAIL_IMAGE_PIXELS:
                return None
            img = ImageOps.exif_transpose(img)
            img = img.convert("RGB")
            # In place, keeping the aspect ratio; images already within 128 px stay as they are.
            img.thumbnail((128, 128), Image.Resampling.LANCZOS)
            buffered = io.BytesIO()
            img.save(buffered, format="jpeg")
            encoded_img = base64.b64encode(buffered.getvalue()).decode("utf-8")
            return f"data:image/jpeg;base64,{encoded_img}"
    except (UnidentifiedImageError, Image.DecompressionBombError, OSError, ValueError):
        return None
