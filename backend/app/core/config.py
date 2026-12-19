from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql+asyncpg://dharti_app:dharti_app@db:5432/dharti"
    migration_database_url: str = "postgresql+asyncpg://dharti:dharti@db:5432/dharti"
    db_nullpool: bool = False

    jwt_secret: str = "dev-secret-change-me-32-bytes-minimum!!"
    access_token_minutes: int = 15
    refresh_token_days: int = 7
    cors_origins: str = "http://localhost:5173"
    public_link_secret: str = "dev-public-links"
    public_base_url: str = "http://localhost:8000"

    minio_endpoint: str = "minio:9000"
    minio_public_endpoint: str = "localhost:9100"
    minio_access_key: str = "dharti"
    minio_secret_key: str = "dharti-secret"
    minio_bucket: str = "dharti-media"
    minio_secure: bool = False

    ai_mode: str = "fake"
    whatsapp_verify_token: str = "dharti-verify"
    whatsapp_app_secret: str = ""
    telephony_webhook_secret: str = "dharti-telephony"

    feature_voice_agent: bool = False
    feature_rainfall_feed: bool = False
    feature_maps_api: bool = False

    @property
    def cors_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
