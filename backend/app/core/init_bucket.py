"""Create the private media bucket on start (replaces a minio/mc init container)."""
import time

from minio import Minio

from app.core.config import settings

c = Minio(settings.minio_endpoint, settings.minio_access_key, settings.minio_secret_key, secure=settings.minio_secure)
for _ in range(30):
    try:
        if not c.bucket_exists(settings.minio_bucket):
            c.make_bucket(settings.minio_bucket)
        print("bucket ready:", settings.minio_bucket)
        break
    except Exception as e:  # noqa: BLE001
        print("waiting for minio:", e)
        time.sleep(1)
