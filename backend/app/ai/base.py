"""AI boundary. Adapters take text/audio in and return data out. They have no DB access and no tools that act."""
from datetime import date
from typing import Protocol

from pydantic import BaseModel, Field, ValidationError, field_validator


class Scored(BaseModel):
    """One extracted value with the model's confidence (0..1)."""
    value: str | float | int | None = None
    confidence: float = Field(0.0, ge=0, le=1)

    @field_validator("value", mode="before")
    @classmethod
    def _blank(cls, v):
        return None if isinstance(v, str) and not v.strip() else v


class Extraction(BaseModel):
    """Strict schema the LLM must return (INT-02 step 3). Unknown keys are rejected."""
    model_config = {"extra": "forbid"}
    farmer_name: Scored = Scored()
    village: Scored = Scored()
    field_ref: Scored = Scored()
    area_value: Scored = Scored()
    area_unit: Scored = Scored()
    crop: Scored = Scored()
    service: Scored = Scored()
    preferred_from: Scored = Scored()  # ISO date, resolved by the model against `today` given in the prompt
    preferred_to: Scored = Scored()
    group_size: Scored = Scored()
    notes: Scored = Scored()


def parse_extraction(raw: str) -> Extraction | None:
    """Schema validation. None = invalid output (the caller flags the request for review, nothing is guessed)."""
    import json
    text = raw.strip()
    if text.startswith("```"):
        text = text.strip("`").removeprefix("json").strip()
    try:
        return Extraction.model_validate(json.loads(text))
    except (ValueError, ValidationError):
        return None


class Catalogue(BaseModel):
    """What the model may see besides the transcript."""
    today: date
    services: list[str]
    units: list[str]
    villages: list[str]


class SpeechToText(Protocol):
    name: str

    async def transcribe(self, audio: bytes, mime: str) -> str: ...


class Extractor(Protocol):
    async def extract_raw(self, transcript: str, cat: Catalogue) -> str:
        """Return the model's raw JSON text. Validation happens outside (parse_extraction)."""
        ...


class WhatsApp(Protocol):
    async def send_text(self, to_phone: str, body: str) -> str:
        """Returns provider message id. Raises on failure."""
        ...

    async def download_media(self, media_id: str) -> tuple[bytes, str]:
        """Returns (bytes, mime type)."""
        ...
