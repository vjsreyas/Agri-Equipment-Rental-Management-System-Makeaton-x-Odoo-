from datetime import date
from typing import Protocol

from pydantic import BaseModel, Field, ValidationError, field_validator


class Scored(BaseModel):
    "One extracted value with the model's confidence (0..1)."
    value: str | float | int | None = None
    confidence: float = Field(0.0, ge=0, le=1)

    @field_validator("value", mode="before")
    @classmethod
    def _blank(cls, v):
        return None if isinstance(v, str) and not v.strip() else v


class Extraction(BaseModel):
    'Strict schema the LLM must return (INT-02 step 3). Unknown keys are rejected.'
    model_config = {"extra": "forbid"}
    farmer_name: Scored = Scored()
    location: Scored = Scored()
    field_name: Scored = Scored()
    notes: Scored = Scored()
    service: Scored = Scored()
    area_value: Scored = Scored()
    area_unit: Scored = Scored()
    preferred_from: Scored = Scored()
    preferred_to: Scored = Scored()


def parse_extraction(raw: str) -> Extraction | None:
    import json
    text = raw.strip()
    if text.startswith("```"):
        text = text.strip("`").removeprefix("json").strip()
    try:
        return Extraction.model_validate(json.loads(text))
    except (ValueError, ValidationError):
        return None


FEEDBACK_TAGS = ("price", "quality", "delay", "operator", "availability", "payment", "communication", "other")


class FeedbackAnalysis(BaseModel):
    'Strict schema the LLM must return for a farmer feedback message. Internal only, never sent to farmers.'
    model_config = {"extra": "forbid"}
    sentiment: str = Field("neutral", pattern="^(positive|neutral|negative)$")
    tags: list[str] = []
    summary: str = Field("", max_length=300)

    @field_validator("tags")
    @classmethod
    def _tags(cls, v):
        return [t for t in dict.fromkeys(v) if t in FEEDBACK_TAGS]


def parse_feedback(raw: str) -> FeedbackAnalysis | None:
    import json
    text = raw.strip()
    if text.startswith("```"):
        text = text.strip("`").removeprefix("json").strip()
    try:
        return FeedbackAnalysis.model_validate(json.loads(text))
    except (ValueError, ValidationError):
        return None


class Catalogue(BaseModel):
    'What the model may see besides the transcript.'
    today: date
    services: list[str]
    units: list[str]
    villages: list[str]
    service_labels: dict[str, str] = {}


class SpeechToText(Protocol):
    name: str

    async def transcribe(self, audio: bytes, mime: str) -> str: ...


class Extractor(Protocol):
    async def extract_raw(self, transcript: str, cat: Catalogue) -> str:
        ...


class FeedbackAnalyzer(Protocol):
    async def analyze_raw(self, text: str) -> str:
        ...


class WhatsApp(Protocol):
    async def send_text(self, to_phone: str, body: str) -> str:
        ...

    async def download_media(self, media_id: str) -> tuple[bytes, str]:
        ...


FEEDBACK_TAGS = ("price", "quality", "delay", "operator", "availability", "payment", "communication", "other")


class FeedbackAnalysis(BaseModel):
    'Strict schema for the feedback analysis. Unknown keys and unknown tags are rejected.'
    model_config = {"extra": "forbid"}
    sentiment: str = Field(pattern=r"^(positive|neutral|negative)$")
    tags: list[str] = []
    summary: str = Field("", max_length=300)

    @field_validator("tags")
    @classmethod
    def _tags(cls, v):
        bad = [t for t in v if t not in FEEDBACK_TAGS]
        if bad:
            raise ValueError(f"unknown tags {bad}")
        return list(dict.fromkeys(v))


def parse_feedback(raw: str) -> FeedbackAnalysis | None:
    import json
    text = raw.strip()
    if text.startswith("```"):
        text = text.strip("`").removeprefix("json").strip()
    try:
        return FeedbackAnalysis.model_validate(json.loads(text))
    except (ValueError, ValidationError):
        return None
