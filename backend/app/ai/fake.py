"""Deterministic fakes (AI_MODE=fake). No network, no randomness."""
import json
import re
import uuid
from datetime import timedelta

from app.ai.base import Catalogue

DEFAULT_TRANSCRIPT = "Rampur se bol raha hoon, 12 bigha soybean, kal seed drill chahiye."


class FakeSTT:
    """Audio bytes that decode as UTF-8 text are returned as the transcript (tests and bench use this).
    Anything else yields the default Hindi sample."""
    name = "fake"

    async def transcribe(self, audio: bytes, mime: str) -> str:
        try:
            t = audio.decode("utf-8").strip()
            if t:
                return t
        except UnicodeDecodeError:
            pass
        return DEFAULT_TRANSCRIPT


UNITS = {"bigha": ["bigha", "बीघा", "बीघे", "beegha"], "acre": ["acre", "एकड़", "ekad", "ekar"], "hectare": ["hectare", "हेक्टेयर"]}
SERVICES = {"seed_drill": ["seed drill", "सीड ड्रिल", "seeddrill"], "rotavator": ["rotavator", "रोटावेटर", "rotavater"],
            "combine": ["combine", "कंबाइन", "कम्बाइन", "harvester"], "straw_reaper": ["straw reaper", "स्ट्रॉ रीपर", "straw"]}
CROPS = {"soybean": ["soybean", "सोयाबीन", "soyabean"], "wheat": ["wheat", "गेहूं", "gehu", "gehun"], "gram": ["gram", "चना", "chana"],
         "maize": ["maize", "मक्का", "makka"], "cotton": ["cotton", "कपास", "kapas"], "paddy": ["paddy", "धान", "dhan"]}
DAYS = [("परसों", 2), ("parso", 2), ("कल", 1), ("kal", 1), ("आज", 0), ("aaj", 0)]


def _find(text: str, table: dict[str, list[str]]) -> str | None:
    low = text.lower()
    for key, words in table.items():
        if any(w.lower() in low for w in words):
            return key
    return None


class FakeExtractor:
    """Keyword/regex stand-in for the LLM. Same contract: returns JSON text for the Extraction schema."""

    async def extract_raw(self, transcript: str, cat: Catalogue) -> str:
        low = transcript.lower()
        out: dict[str, dict] = {}

        def put(k, v, c=0.95):
            if v is not None:
                out[k] = {"value": v, "confidence": c}

        unit = _find(transcript, UNITS)
        m = re.search(r"(\d+(?:\.\d+)?)\s*(?:" + "|".join(re.escape(w) for ws in UNITS.values() for w in ws) + ")", low)
        if m:
            put("area_value", float(m.group(1)))
        put("area_unit", unit, 0.97 if m else 0.6)
        put("crop", _find(transcript, CROPS), 0.9)
        put("service", _find(transcript, SERVICES))
        for v in cat.villages:
            if v.lower() in low:
                put("village", v, 0.94)
                break
        for w, off in DAYS:
            if re.search(rf"(?<!\w){re.escape(w)}(?!\w)", low):
                put("preferred_from", (cat.today + timedelta(days=off)).isoformat(), 0.88)
                break
        return json.dumps(out)


class FakeWhatsApp:
    """Records sends in-process. `fail_next` makes the next N sends raise (outbox retry tests)."""
    sent: list[tuple[str, str]] = []
    media: dict[str, tuple[bytes, str]] = {}
    fail_next: int = 0

    async def send_text(self, to_phone: str, body: str) -> str:
        cls = type(self)
        if cls.fail_next > 0:
            cls.fail_next -= 1
            raise RuntimeError("fake whatsapp: simulated send failure")
        cls.sent.append((to_phone, body))
        return f"fake.{uuid.uuid4().hex[:12]}"

    async def download_media(self, media_id: str) -> tuple[bytes, str]:
        return type(self).media.get(media_id, (DEFAULT_TRANSCRIPT.encode(), "audio/ogg"))

    @classmethod
    def reset(cls):
        cls.sent, cls.media, cls.fail_next = [], {}, 0
