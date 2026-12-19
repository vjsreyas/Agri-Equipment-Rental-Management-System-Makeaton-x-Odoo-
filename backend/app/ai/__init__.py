"""Adapter factory. AI_MODE=fake gives deterministic fakes; live picks providers from env.
WhatsApp sending is also faked in fake mode so no test or dev run can message a real farmer."""
from app.ai.base import Extractor, SpeechToText, WhatsApp
from app.core.config import settings

_STT = {"sarvam": "SarvamSTT", "whisper": "WhisperSTT", "gemini": "GeminiSTT"}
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
    return live.OpenAIExtractor() if settings.llm_provider == "openai" else live.AnthropicExtractor()


def get_whatsapp() -> WhatsApp:
    if settings.ai_mode != "live":
        from app.ai.fake import FakeWhatsApp
        return FakeWhatsApp()
    from app.ai.live import CloudWhatsApp
    return CloudWhatsApp()
