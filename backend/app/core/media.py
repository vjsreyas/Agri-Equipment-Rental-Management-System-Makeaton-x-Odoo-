"""Upload limits. A presigned PUT cannot cap size, so limits are checked twice:
when the URL is issued (declared type/size) and when a media_key is attached to a record (real object)."""
from app.core import storage
from app.core.config import settings
from app.core.enums import ErrorCode, MediaPurpose
from app.core.errors import AppError

IMAGES = {"image/jpeg", "image/png", "image/webp"}
AUDIO = {"audio/ogg", "audio/mpeg", "audio/mp4", "audio/wav", "audio/webm"}
DOCS = IMAGES | {"application/pdf"}
RULES: dict[MediaPurpose, tuple[set[str], str]] = {
    MediaPurpose.meter_photo: (IMAGES, "max_image_bytes"), MediaPurpose.field_photo: (IMAGES, "max_image_bytes"),
    MediaPurpose.farmer_photo: (IMAGES, "max_image_bytes"), MediaPurpose.receipt: (IMAGES, "max_image_bytes"),
    MediaPurpose.tool_condition: (IMAGES, "max_image_bytes"), MediaPurpose.breakdown: (IMAGES, "max_image_bytes"),
    MediaPurpose.subsidy_doc: (DOCS, "max_doc_bytes"), MediaPurpose.voice_note: (AUDIO, "max_audio_bytes"),
}


def validate_declared(purpose: MediaPurpose, content_type: str, size: int | None) -> None:
    types, cap = RULES[purpose]
    limit = getattr(settings, cap)
    if content_type not in types:
        raise AppError(ErrorCode.VALIDATION_FAILED, f"{content_type} is not allowed for {purpose}.", {"allowed": sorted(types)})
    if size is not None and size > limit:
        raise AppError(ErrorCode.VALIDATION_FAILED, f"File too large ({size} bytes). Limit is {limit} bytes.", {"max_bytes": limit})


async def require(key: str | None, *purposes: MediaPurpose) -> str | None:
    """Check a media_key that a client sends: known prefix, object exists, type and size within limits.
    Offending objects are deleted so they cannot be fetched later."""
    if not key:
        return None
    prefix = key.split("/", 1)[0]
    if ".." in key or prefix not in {p.value for p in (purposes or tuple(MediaPurpose))}:
        raise AppError(ErrorCode.VALIDATION_FAILED, "That media key is not valid for this field.", {"media_key": key})
    info = await storage.stat(key)
    if info is None:
        raise AppError(ErrorCode.VALIDATION_FAILED, "The file was not uploaded yet. Upload it, then retry.", {"media_key": key})
    size, ctype = info
    types, cap = RULES[MediaPurpose(prefix)]
    if ctype.split(";")[0] not in types or size > getattr(settings, cap):
        await storage.remove(key)
        raise AppError(ErrorCode.VALIDATION_FAILED, "The uploaded file has a disallowed type or is too large and was removed.",
                       {"media_key": key, "size": size, "content_type": ctype})
    return key
