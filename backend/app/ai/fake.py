import json
import re
import uuid
from datetime import timedelta

from app.ai.base import Catalogue, FEEDBACK_TAGS

DEFAULT_TRANSCRIPT = "Rampur se bol raha hoon, 12 bigha soybean, kal seed drill chahiye."


class FakeSTT:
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
        svc = _find(transcript, SERVICES)
        put("service", svc)
        crop = _find(transcript, CROPS)
        put("notes", " ".join(x for x in (svc and f"Needs {svc.replace('_', ' ')}", crop and f"for {crop}",
                                           m and unit and f"on {m.group(1)} {unit}") if x) or "Farmer request", 0.9)
        for key, pat in (("farmer_name", r"(?:name|naam|नाम)\s*[:\-]?\s*([^,.\n]+)"),
                         ("location", r"(?:village|location|gaon|gaanv|गाँव|गांव)\s*[:\-]?\s*([^,.\n]+)"),
                         ("field_name", r"(?:field|khet|खेत)\s*[:\-]?\s*([^,.\n]+)")):
            mm = re.search(pat, transcript, re.I)
            if mm:
                put(key, mm.group(1).strip(), 0.9)
        for w, off in DAYS:
            if re.search(rf"(?<!\w){re.escape(w)}(?!\w)", low):
                put("preferred_from", (cat.today + timedelta(days=off)).isoformat(), 0.88)
                break
        return json.dumps(out)


FB_TAGS = {
    "price": ["price", "rate", "costly", "expensive", "dear", "mahang", "दाम", "रेट", "महंगा", "पैसे"],
    "quality": ["quality", "work", "clean", "kaam", "काम", "सफाई", "गुणवत्ता"],
    "delay": ["late", "delay", "wait", "der ", "देर", "इंतज़ार", "इंतजार"],
    "operator": ["operator", "driver", "behaviour", "ऑपरेटर", "ड्राइवर", "व्यवहार"],
    "availability": ["available", "not available", "slot", "booking", "नहीं मिला", "उपलब्ध"],
    "payment": ["payment", "bill", "invoice", "udhaar", "बिल", "भुगतान", "उधार"],
    "communication": ["call", "phone", "reply", "inform", "बताया", "फोन", "जवाब"],
}
FB_POS = ["good", "great", "thanks", "thank", "happy", "best", "excellent", "badhiya", "accha", "अच्छा", "बढ़िया", "धन्यवाद", "शुक्रिया", "खुश"]
FB_NEG = ["bad", "poor", "late", "worst", "problem", "angry", "costly", "expensive", "delay", "kharab", "mahang",
          "बुरा", "खराब", "देर", "समस्या", "गलत", "महंगा", "नाराज"]


def keyword_feedback(text: str, rating: int | None = None) -> dict:
    'Deterministic analysis: the fake adapter, and the fallback when the live model fails.'
    t = (text or "").lower()
    p, n = sum(w in t for w in FB_POS), sum(w in t for w in FB_NEG)
    if p == n and rating:
        sentiment = "positive" if rating >= 4 else "negative" if rating <= 2 else "neutral"
    else:
        sentiment = "positive" if p > n else "negative" if n > p else "neutral"
    tags = [k for k, ws in FB_TAGS.items() if any(w in t for w in ws)] or ["other"]
    one = " ".join((text or "").split())
    return {"sentiment": sentiment, "tags": tags, "summary": (one[:140] + "…") if len(one) > 140 else one}


class FakeFeedbackAnalyzer:
    async def analyze_raw(self, text: str) -> str:
        return json.dumps(keyword_feedback(text))


class FakeWhatsApp:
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
class FakeFeedbackAnalyzer:
    async def analyze_raw(self, text: str) -> str:
        low = f" {text.lower()} "
        p, n = sum(w in low for w in FB_POS), sum(w in low for w in FB_NEG)
        tags = [k for k, ws in FB_TAGS.items() if any(w in low for w in ws)]
        tags = [t for t in tags if t in FEEDBACK_TAGS] or ["other"]
        summary = " ".join(text.split())[:140]
        return json.dumps({"sentiment": "positive" if p > n else "negative" if n > p else "neutral", "tags": tags, "summary": summary})


class FakeWhatsApp:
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
