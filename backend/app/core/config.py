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
    legal_contact: str = ""  # shown on the public legal pages, e.g. an email or phone number
    public_web_url: str = ""  # when set, public links point at the web app (/p/...) instead of the raw API

    minio_endpoint: str = "minio:9000"
    minio_public_endpoint: str = "localhost:9100"
    minio_access_key: str = "dharti"
    minio_secret_key: str = "dharti-secret"
    minio_bucket: str = "dharti-media"
    minio_secure: bool = False

    ai_mode: str = "fake"
    stt_provider: str = "whisper"
    stt_model: str = ""
    llm_provider: str = "anthropic"
    llm_model: str = ""
    openai_api_key: str = ""
    anthropic_api_key: str = ""
    gemini_api_key: str = ""
    sarvam_api_key: str = ""
    stt_fallback: str = "sarvam"
    sarvam_model: str = "saarika:v2.5"
    whatsapp_access_token: str = ""
    whatsapp_phone_number_id: str = ""
    whatsapp_graph_url: str = "https://graph.facebook.com/v21.0"
    confidence_threshold: float = 0.75

    lockout_max_fails: int = 5
    lockout_minutes: int = 15
    otp_ttl_minutes: int = 10
    voice_note_limit: int = 5
    voice_note_window_minutes: int = 10
    max_image_bytes: int = 5_000_000
    max_audio_bytes: int = 10_000_000
    max_doc_bytes: int = 10_000_000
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
