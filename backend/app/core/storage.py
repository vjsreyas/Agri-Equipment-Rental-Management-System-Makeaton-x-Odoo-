from datetime import timedelta
from functools import lru_cache

from minio import Minio

from app.core.config import settings


@lru_cache
def public_client() -> Minio:
    # Presigning is offline; region avoids a network lookup. Host must be what the browser reaches.
    return Minio(settings.minio_public_endpoint, settings.minio_access_key, settings.minio_secret_key,
                 secure=settings.minio_secure, region="us-east-1")


def put_url(key: str, minutes: int = 15) -> str:
    return public_client().presigned_put_object(settings.minio_bucket, key, expires=timedelta(minutes=minutes))


def get_url(key: str | None, minutes: int = 15) -> str | None:
    return public_client().presigned_get_object(settings.minio_bucket, key, expires=timedelta(minutes=minutes)) if key else None


@lru_cache
def internal_client() -> Minio:
    return Minio(settings.minio_endpoint, settings.minio_access_key, settings.minio_secret_key, secure=settings.minio_secure)


async def put_bytes(key: str, data: bytes, content_type: str) -> None:
    """Server-side upload (worker). The minio SDK is blocking, so run it in a thread."""
    import asyncio
    import io
    await asyncio.to_thread(internal_client().put_object, settings.minio_bucket, key, io.BytesIO(data), len(data),
                            content_type=content_type)


async def stat(key: str) -> tuple[int, str] | None:
    """(size, content_type) of a stored object, or None when it was never uploaded."""
    import asyncio

    def _stat():
        try:
            o = internal_client().stat_object(settings.minio_bucket, key)
            return o.size, o.content_type or ""
        except Exception:  # noqa: BLE001
            return None
    return await asyncio.to_thread(_stat)


async def remove(key: str) -> None:
    import asyncio
    await asyncio.to_thread(internal_client().remove_object, settings.minio_bucket, key)
