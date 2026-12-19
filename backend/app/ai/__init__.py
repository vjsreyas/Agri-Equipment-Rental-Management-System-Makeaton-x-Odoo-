from app.ai.base import Extractor, SpeechToText, WhatsApp
from app.core.config import settings

_STT = {"whisper": "WhisperSTT", "gemini": "GeminiSTT", "sarvam": "SarvamSTT"}
STT_NAMES = tuple(_STT)


def get_stt(provider: str | None = None) -> SpeechToText:
    if settings.ai_mode != "live":
        from app.ai.fake import FakeSTT
        return FakeSTT()
    from app.ai import live
    return getattr(live, _STT[provider or settings.stt_provider])()


def get_extractor() -> Extractor:
    if settings.ai_mode != "live":
        from app.ai.fake import FakeExtractor
        return FakeExtractor()
    from app.ai import live
    if settings.llm_provider == "gemini":
        return live.GeminiExtractor()
    return live.OpenAIExtractor() if settings.llm_provider == "openai" else live.AnthropicExtractor()


def get_whatsapp() -> WhatsApp:
    if settings.ai_mode != "live":
        from app.ai.fake import FakeWhatsApp
        return FakeWhatsApp()
    from app.ai.live import CloudWhatsApp
    return CloudWhatsApp()
