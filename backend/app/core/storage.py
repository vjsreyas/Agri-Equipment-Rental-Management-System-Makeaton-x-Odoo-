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
