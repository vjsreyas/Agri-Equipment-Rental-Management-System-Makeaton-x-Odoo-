from datetime import date, datetime
from uuid import UUID

from app.core.common import ID_FARMER, ID_GENERIC, TS
from app.core.schema import F, O, Schema, ex
from app.feedback.models import FeedbackChannel, FeedbackOrigin, FeedbackState, Sentiment


class FeedbackOut(Schema):
    model_config = ex({"id": ID_GENERIC, "farmer_id": ID_FARMER, "farmer_name": "Ramesh Patel", "phone": "+919826012345",
                       "village_id": ID_GENERIC, "village_name": "Rampura", "service_code": "rotavator", "service_name": "Rotavator",
                       "booking_id": ID_GENERIC, "booking_ref": "BK-5001", "job_id": ID_GENERIC, "channel": "whatsapp_voice",
                       "origin": "auto", "state": "received", "rating": 4, "text": None, "transcript": "4 काम अच्छा था पर देर हुई",
                       "audio_url": None, "sentiment": "positive", "tags": ["quality", "delay"],
                       "summary": "Good work but arrived late.", "requested_at": TS, "received_at": TS, "recorded_by": None, "created_at": TS})
    id: UUID = F("Feedback id.")
    farmer_id: UUID | None = O("Farmer, if known.")
    farmer_name: str | None = O("Farmer name.")
    phone: str | None = O("Farmer phone.")
    village_id: UUID | None = O("Village.")
    village_name: str | None = O("Village name.")
    service_code: str | None = O("Service the feedback is about.")
    service_name: str | None = O("Service name.")
    booking_id: UUID | None = O("Related booking.")
    booking_ref: str | None = O("Booking reference.")
    job_id: UUID | None = O("Related job.")
    channel: FeedbackChannel | None = O("How the feedback arrived.")
    origin: FeedbackOrigin = F("auto = WhatsApp request after a verified job, manual = staff entry.")
    state: FeedbackState = F("requested = waiting for the farmer's answer.")
    rating: int | None = O("1 to 5 stars.")
    text: str | None = O("Typed text.")
    transcript: str | None = O("Speech-to-text transcript of a voice note.")
    audio_url: str | None = O("Presigned voice-note URL (short lived).")
    sentiment: Sentiment | None = O("AI sentiment.")
    tags: list[str] = F("Topics: price, quality, delay, operator, availability, payment, communication, other.")
    summary: str | None = O("One-line English summary.")
    requested_at: datetime | None = O("When the WhatsApp request was queued.")
    received_at: datetime | None = O("When the answer arrived.")
    recorded_by: UUID | None = O("Staff user who entered it.")
    created_at: datetime = F("Row created.")


class FeedbackIn(Schema):
    model_config = ex({"farmer_id": ID_FARMER, "channel": "call", "rating": 3, "text": "रेट ज्यादा लगा", "tags": ["price"]})
    farmer_id: UUID | None = O("Farmer (or give phone).")
    phone: str | None = O("Farmer phone when not in the system.")
    booking_id: UUID | None = O("Booking the feedback is about.")
    channel: FeedbackChannel = F("call or walk_in.")
    rating: int | None = O("1 to 5 stars.", ge=1, le=5)
    text: str = F("What the farmer said.", min_length=1, max_length=2000)
    tags: list[str] | None = O("Override the AI tags.")
    sentiment: Sentiment | None = O("Override the AI sentiment.")
    received_at: datetime | None = O("When it was said (defaults to now).")


class FeedbackPatch(Schema):
    model_config = ex({"tags": ["price"], "sentiment": "negative"})
    tags: list[str] | None = O("Corrected tags.")
    sentiment: Sentiment | None = O("Corrected sentiment.")
    summary: str | None = O("Corrected summary.", max_length=300)


class FeedbackRequestIn(Schema):
    model_config = ex({"booking_id": ID_GENERIC})
    booking_id: UUID = F("Booking to (re)send the WhatsApp feedback request for.")


class FeedbackRequestOut(Schema):
    model_config = ex({"feedback_id": ID_GENERIC, "queued": True})
    feedback_id: UUID = F("Feedback row waiting for the answer.")
    queued: bool = F("WhatsApp message queued.")


class TagCount(Schema):
    model_config = ex({"tag": "price", "count": 3})
    tag: str = F("Tag.")
    count: int = F("Occurrences.")


class ChannelCount(Schema):
    model_config = ex({"channel": "call", "count": 3})
    channel: str = F("Channel.")
    count: int = F("Responses.")


class Totals(Schema):
    model_config = ex({"requested": 10, "received": 6, "response_rate": 0.6, "avg_rating": 4.1, "positive": 4, "neutral": 1, "negative": 1})
    requested: int = F("Automatic requests sent in the range.")
    received: int = F("Answers received in the range.")
    response_rate: float | None = O("Auto answers divided by requests, 0..1.")
    avg_rating: float | None = O("Average stars.")
    positive: int = F("Positive answers.")
    neutral: int = F("Neutral answers.")
    negative: int = F("Negative answers.")


class Breakdown(Schema):
    model_config = ex({"key": "rotavator", "name": "Rotavator", "bookings": 12, "revenue_paise": 1800000, "avg_rating": 3.5,
                       "feedback_count": 4, "top_tags": [{"tag": "price", "count": 2}]})
    key: str = F("Service code or village id.")
    name: str = F("Display name.")
    bookings: int = F("Bookings in the range.")
    revenue_paise: int = F("Invoiced revenue in paise.")
    avg_rating: float | None = O("Average stars.")
    feedback_count: int = F("Answers received.")
    top_tags: list[TagCount] = F("Most frequent tags.")


class WeekPoint(Schema):
    model_config = ex({"week": "2026-W51", "avg_rating": 4.2, "count": 5})
    week: str = F("ISO week (IST).")
    avg_rating: float | None = O("Average stars.")
    count: int = F("Answers.")


class FocusArea(Schema):
    model_config = ex({"kind": "low_rating_service", "severity": "high", "title": "Combine is rated lowest (2.5 of 5)",
                       "detail": "4 answers.", "service_code": "combine", "village_id": None})
    kind: str = F("Finding type.")
    severity: str = F("high, medium or low.")
    title: str = F("Plain-language finding.")
    detail: str = F("Suggested next step.")
    service_code: str | None = O("Service concerned.")
    village_id: str | None = O("Village concerned.")


class InsightsOut(Schema):
    model_config = ex({"range": "week", "date_from": "2026-12-14", "date_to": "2026-12-20",
                       "totals": Totals.model_config["json_schema_extra"]["examples"][0], "by_service": [], "by_village": [],
                       "tag_counts": [], "weekly_trend": [], "channels": [], "focus_areas": []})
    range: str = F("today, week, season or custom.")
    date_from: date = F("First day.")
    date_to: date = F("Last day.")
    totals: Totals = F("Headline numbers.")
    by_service: list[Breakdown] = F("Per service: feedback vs bookings and revenue.")
    by_village: list[Breakdown] = F("Per village.")
    tag_counts: list[TagCount] = F("Tag frequencies.")
    weekly_trend: list[WeekPoint] = F("Answers and rating per week.")
    channels: list[ChannelCount] = F("Answers per channel.")
    focus_areas: list[FocusArea] = F("Ranked deterministic findings: where to focus.")
