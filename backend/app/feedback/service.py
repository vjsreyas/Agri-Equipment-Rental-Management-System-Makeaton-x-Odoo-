import logging
import re
import uuid
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta

from sqlalchemy import func, or_, select

from app import ai
from app.ai.base import FEEDBACK_TAGS, FeedbackAnalysis, parse_feedback
from app.audit.service import emit
from app.core.config import settings
from app.core.enums import ErrorCode, SseChannel as CH, TemplateKey
from app.core.errors import AppError, not_found
from app.core.jobqueue import enqueue
from app.core.pagination import paginate
from app.core.timeutil import IST, ist_today, utcnow
from app.farmers.models import Farmer, Village
from app.feedback.models import Feedback, FeedbackChannel, FeedbackOrigin, FeedbackState, Sentiment
from app.notify.service import queue_message

log = logging.getLogger(__name__)
HI_DIGITS = str.maketrans("०१२३४५६७८९", "0123456789")
OPEN_DAYS = 7


def parse_rating(text: str | None) -> int | None:
    'A leading 1-5 ("4", "4/5", "५ बहुत अच्छा"); anything else leaves the rating empty.'
    m = re.match(r"\s*([1-5])(?!\d)(?![.,]\d)", (text or "").translate(HI_DIGITS))
    return int(m.group(1)) if m else None


async def analyze(text: str) -> FeedbackAnalysis:
    'Schema-validated sentiment, tags and English summary. Internal only; any failure falls back to the deterministic keyword analyzer.'
    if not text.strip():
        return FeedbackAnalysis(sentiment="neutral", tags=[], summary="")
    try:
        out = parse_feedback(await ai.get_feedback_analyzer().analyze_raw(text))
        if out:
            return out
    except Exception:
        log.warning("feedback analysis failed, using keyword fallback", exc_info=True)
    from app.ai.fake import FakeFeedbackAnalyzer
    return parse_feedback(await FakeFeedbackAnalyzer().analyze_raw(text)) or FeedbackAnalysis()


def clean_tags(tags: list[str] | None) -> list[str]:
    return [t for t in dict.fromkeys(tags or []) if t in FEEDBACK_TAGS]


async def _context(db, booking_id) -> dict:
    'Service, village, job and farmer of a booking, copied onto the feedback row so reports never need re-joins.'
    from app.jobs.models import Job
    from app.scheduling.models import Booking, Service
    b = await db.get(Booking, booking_id)
    if b is None:
        raise not_found("Booking")
    svc = await db.get(Service, b.service_id)
    job = (await db.execute(select(Job.id).where(Job.booking_id == b.id))).scalar_one_or_none()
    farmer = await db.get(Farmer, b.farmer_id)
    return {"booking_id": b.id, "job_id": job, "service_code": svc.code.value, "farmer_id": b.farmer_id,
            "village_id": b.village_id or (farmer and farmer.village_id), "phone": farmer and farmer.phone}


# ---- automatic request ----

async def schedule_request(db, job_id: uuid.UUID) -> None:
    'Called when a job becomes verified. One delayed request per job (dedupe key).'
    from app.config import service as cfg
    minutes = (await cfg.get_all(db)).get("feedback_delay_minutes", 120)
    delay = timedelta(minutes=max(int(minutes), 0))
    await enqueue(db, "feedback_request", {"job_id": str(job_id)}, run_at=utcnow() + delay, dedupe_key=f"feedback_request:{job_id}")


async def send_request(db, job_id: uuid.UUID) -> Feedback | None:
    from app.jobs.models import Job
    job = await db.get(Job, job_id)
    if job is None:
        return None
    existing = (await db.execute(select(Feedback).where(Feedback.job_id == job_id, Feedback.origin == FeedbackOrigin.auto))).scalar_one_or_none()
    if existing:
        return existing
    ctx = await _context(db, job.booking_id)
    if not ctx["phone"]:
        return None
    from app.scheduling.models import Booking
    ref = (await db.get(Booking, job.booking_id)).ref
    fb = Feedback(**ctx, origin=FeedbackOrigin.auto, state=FeedbackState.requested, requested_at=utcnow(), tags=[])
    db.add(fb)
    await db.flush()
    await queue_message(db, ctx["phone"], TemplateKey.feedback_request, {"ref": ref}, ctx["farmer_id"],
                        dedupe_key=f"feedback_request:{fb.id}:0")
    return fb


async def request_for_booking(db, actor, booking_id: uuid.UUID) -> tuple[Feedback, bool]:
    'Staff re-send: reuse the open request (or create one) and send the WhatsApp message again.'
    from app.scheduling.models import Booking
    ctx = await _context(db, booking_id)
    if not ctx["phone"]:
        raise AppError(ErrorCode.VALIDATION_FAILED, "This farmer has no phone number.")
    ref = (await db.get(Booking, booking_id)).ref
    fb = (await db.execute(select(Feedback).where(Feedback.booking_id == booking_id, Feedback.state == FeedbackState.requested)
                           .order_by(Feedback.created_at.desc()).limit(1))).scalar_one_or_none()
    if fb is None:
        fb = Feedback(**{**ctx, "job_id": ctx["job_id"] if not await _auto_exists(db, ctx["job_id"]) else None},
                      origin=FeedbackOrigin.auto, state=FeedbackState.requested, tags=[])
        db.add(fb)
    fb.requested_at = utcnow()
    await db.flush()
    await queue_message(db, ctx["phone"], TemplateKey.feedback_request, {"ref": ref}, ctx["farmer_id"],
                        dedupe_key=f"feedback_request:{fb.id}:{int(utcnow().timestamp())}")
    await emit(db, actor, "feedback.requested", "feedback", fb.id, data={"booking_ref": ref})
    return fb, True


async def _auto_exists(db, job_id) -> bool:
    return bool(job_id) and (await db.execute(select(Feedback.id).where(Feedback.job_id == job_id, Feedback.origin == FeedbackOrigin.auto))).first() is not None


# ---- inbound answer ----

async def open_request(db, phone: str) -> Feedback | None:
    since = utcnow() - timedelta(days=OPEN_DAYS)
    return (await db.execute(select(Feedback).where(Feedback.phone == phone, Feedback.state == FeedbackState.requested,
                                                    Feedback.requested_at > since)
                             .order_by(Feedback.requested_at.desc()).limit(1).with_for_update())).scalar_one_or_none()


async def answer(db, fb: Feedback, ev, text: str) -> Feedback:
    'Store a WhatsApp reply (text or transcribed voice note) as the answer, analyse it and queue the fixed thank-you.'
    from app.core.enums import InboundSource
    voice = ev.source == InboundSource.whatsapp_voice
    fb.rating = parse_rating(text)
    if voice:
        fb.transcript, fb.media_key, fb.channel = text, ev.media_key, FeedbackChannel.whatsapp_voice
    else:
        fb.text, fb.channel = text, FeedbackChannel.whatsapp_text
    a = await analyze(text)
    fb.sentiment, fb.tags, fb.summary = Sentiment(a.sentiment), clean_tags(a.tags), a.summary or None
    fb.state, fb.received_at = FeedbackState.received, utcnow()
    await db.flush()
    await queue_message(db, ev.phone, TemplateKey.feedback_thanks, {}, fb.farmer_id, dedupe_key=f"feedback_thanks:{ev.id}")
    await emit(db, None, "feedback.received", "feedback", fb.id, channels=(CH.inbox,), audit=False,
               data={"rating": fb.rating, "sentiment": fb.sentiment.value if fb.sentiment else None, "phone": fb.phone})
    return fb


# ---- manual entry ----

async def record_manual(db, actor, body) -> Feedback:
    from app.intake.service import norm_phone
    ctx: dict = {}
    if body.booking_id:
        ctx = await _context(db, body.booking_id)
        ctx["job_id"] = None
    farmer = await db.get(Farmer, body.farmer_id or ctx.get("farmer_id")) if (body.farmer_id or ctx.get("farmer_id")) else None
    if body.farmer_id and farmer is None:
        raise not_found("Farmer")
    if farmer is None and not body.phone:
        raise AppError(ErrorCode.VALIDATION_FAILED, "Choose a farmer or enter a phone number.", {"required": ["farmer_id", "phone"]})
    if farmer is None:
        farmer = (await db.execute(select(Farmer).where(Farmer.phone == norm_phone(body.phone)))).scalar_one_or_none()
    a = await analyze(body.text)
    tags = clean_tags(body.tags) if body.tags is not None else clean_tags(a.tags)
    now = utcnow()
    fb = Feedback(**{**ctx, "farmer_id": farmer and farmer.id, "phone": farmer.phone if farmer else norm_phone(body.phone),
                     "village_id": ctx.get("village_id") or (farmer and farmer.village_id)},
                  origin=FeedbackOrigin.manual, state=FeedbackState.received, channel=body.channel, rating=body.rating,
                  text=body.text.strip(), sentiment=body.sentiment or Sentiment(a.sentiment), tags=tags, summary=a.summary or None,
                  received_at=min(body.received_at or now, now), recorded_by=actor.id)
    db.add(fb)
    await db.flush()
    await emit(db, actor, "feedback.recorded", "feedback", fb.id, channels=(CH.inbox,), data={"rating": fb.rating})
    return fb


# ---- read ----

async def out_many(db, rows: list[Feedback]) -> list[dict]:
    from app.core import storage
    from app.scheduling.models import Booking, Service
    farmers = {f.id: f for f in (await db.execute(select(Farmer).where(Farmer.id.in_({r.farmer_id for r in rows if r.farmer_id})))).scalars()}
    vids = {r.village_id for r in rows if r.village_id}
    villages = {v.id: v for v in (await db.execute(select(Village).where(Village.id.in_(vids)))).scalars()}
    refs = dict((await db.execute(select(Booking.id, Booking.ref).where(Booking.id.in_({r.booking_id for r in rows if r.booking_id})))).all())
    svc = {s.code.value: s.name for s in (await db.execute(select(Service))).scalars()}
    out = []
    for r in rows:
        f, v = farmers.get(r.farmer_id), villages.get(r.village_id)
        url = storage.get_url(r.media_key)
        out.append({"id": r.id, "farmer_id": r.farmer_id, "farmer_name": f and f.name, "phone": r.phone, "village_id": r.village_id,
                    "village_name": v and v.name, "service_code": r.service_code, "service_name": svc.get(r.service_code or ""),
                    "booking_id": r.booking_id, "booking_ref": refs.get(r.booking_id), "job_id": r.job_id, "channel": r.channel,
                    "origin": r.origin, "state": r.state, "rating": r.rating, "text": r.text, "transcript": r.transcript,
                    "audio_url": url, "sentiment": r.sentiment, "tags": list(r.tags or []), "summary": r.summary,
                    "requested_at": r.requested_at, "received_at": r.received_at, "recorded_by": r.recorded_by, "created_at": r.created_at})
    return out


def _day_start(d: date) -> datetime:
    return datetime.combine(d, datetime.min.time(), IST)


async def list_page(db, *, q=None, sentiment=None, channel=None, origin=None, state=None, service_code=None, village_id=None,
                    rating=None, date_from=None, date_to=None, cursor=None, limit=50):
    stmt = select(Feedback).outerjoin(Farmer, Farmer.id == Feedback.farmer_id)
    if q:
        like = f"%{q.strip()}%"
        stmt = stmt.where(or_(Farmer.name.ilike(like), Feedback.phone.ilike(like), Feedback.text.ilike(like),
                              Feedback.transcript.ilike(like), Feedback.summary.ilike(like)))
    for col, val in ((Feedback.sentiment, sentiment), (Feedback.channel, channel), (Feedback.origin, origin), (Feedback.state, state),
                     (Feedback.service_code, service_code), (Feedback.village_id, village_id), (Feedback.rating, rating)):
        if val is not None:
            stmt = stmt.where(col == val)
    when = func.coalesce(Feedback.received_at, Feedback.requested_at, Feedback.created_at)
    if date_from:
        stmt = stmt.where(when >= _day_start(date_from))
    if date_to:
        stmt = stmt.where(when < _day_start(date_to + timedelta(days=1)))
    items, nxt = await paginate(db, stmt, Feedback.created_at, Feedback.id, cursor, limit, desc=True,
                                cast=lambda s: datetime.fromisoformat(s))
    return await out_many(db, items), nxt


async def patch(db, actor, fb: Feedback, body) -> Feedback:
    if body.tags is not None:
        fb.tags = clean_tags(body.tags)
    if body.sentiment is not None:
        fb.sentiment = body.sentiment
    if body.summary is not None:
        fb.summary = body.summary.strip() or None
    await emit(db, actor, "feedback.updated", "feedback", fb.id)
    return fb


# ---- insights ----

def resolve_range(rng: str, d_from: date | None, d_to: date | None) -> tuple[date, date]:
    today = ist_today()
    if rng == "today":
        return today, today
    if rng == "week":
        return today - timedelta(days=6), today
    if rng == "season":
        return today - timedelta(days=119), today
    if rng == "custom":
        if not d_from or not d_to or d_from > d_to:
            raise AppError(ErrorCode.VALIDATION_FAILED, "Custom range needs from and to dates, from <= to.", {"required": ["from", "to"]})
        return d_from, d_to
    raise AppError(ErrorCode.VALIDATION_FAILED, "range must be today, week, season or custom.")


def _avg(xs: list[int]) -> float | None:
    return round(sum(xs) / len(xs), 2) if xs else None


async def _bookings(db, d1: date, d2: date) -> dict:
    'bookings and invoiced revenue per service code and per village over the range (by booking receipt day).'
    from app.billing.models import Invoice, InvoiceLine
    from app.core.enums import BookingState, InvoiceState
    from app.jobs.models import Job
    from app.scheduling.models import Booking, Service
    lo, hi = _day_start(d1), _day_start(d2 + timedelta(days=1))
    base = [Booking.received_at >= lo, Booking.received_at < hi, Booking.state != BookingState.cancelled]
    rows = (await db.execute(select(Service.code, Booking.village_id, func.count()).join(Service, Service.id == Booking.service_id)
                             .where(*base).group_by(Service.code, Booking.village_id))).all()
    rev = (await db.execute(select(Service.code, Booking.village_id, func.coalesce(func.sum(InvoiceLine.amount_paise), 0))
                            .select_from(InvoiceLine).join(Invoice, Invoice.id == InvoiceLine.invoice_id)
                            .join(Job, Job.id == InvoiceLine.job_id).join(Booking, Booking.id == Job.booking_id)
                            .join(Service, Service.id == Booking.service_id)
                            .where(*base, Invoice.state != InvoiceState.void).group_by(Service.code, Booking.village_id))).all()
    out = {"svc": Counter(), "vil": Counter(), "svc_rev": Counter(), "vil_rev": Counter()}
    for code, vid, n in rows:
        out["svc"][code.value] += n
        if vid:
            out["vil"][str(vid)] += n
    for code, vid, amt in rev:
        out["svc_rev"][code.value] += int(amt)
        if vid:
            out["vil_rev"][str(vid)] += int(amt)
    return out


async def _received(db, d1: date, d2: date) -> list[Feedback]:
    lo, hi = _day_start(d1), _day_start(d2 + timedelta(days=1))
    return list((await db.execute(select(Feedback).where(Feedback.state == FeedbackState.received, Feedback.received_at >= lo,
                                                         Feedback.received_at < hi))).scalars())


def _top(rows: list[Feedback], n=3) -> list[dict]:
    c = Counter(t for r in rows for t in (r.tags or []))
    return [{"tag": t, "count": k} for t, k in c.most_common(n)]


def _breakdown(rows, key_of, names, bookings, revenue) -> list[dict]:
    groups = defaultdict(list)
    for r in rows:
        k = key_of(r)
        if k:
            groups[k].append(r)
    keys = set(groups) | set(bookings)
    out = [{"key": k, "name": names.get(k, k), "bookings": bookings.get(k, 0), "revenue_paise": revenue.get(k, 0),
            "avg_rating": _avg([r.rating for r in groups.get(k, []) if r.rating]), "feedback_count": len(groups.get(k, [])),
            "top_tags": _top(groups.get(k, []))} for k in keys]
    return sorted(out, key=lambda x: (-x["bookings"], x["name"]))


async def insights(db, rng: str, d_from: date | None, d_to: date | None) -> dict:
    from app.scheduling.models import Service
    d1, d2 = resolve_range(rng, d_from, d_to)
    span = (d2 - d1).days + 1
    p1, p2 = d1 - timedelta(days=span), d1 - timedelta(days=1)
    rows, prev_rows = await _received(db, d1, d2), await _received(db, p1, p2)
    bk, prev_bk = await _bookings(db, d1, d2), await _bookings(db, p1, p2)
    snames = {s.code.value: s.name for s in (await db.execute(select(Service))).scalars()}
    vnames = {str(v.id): v.name for v in (await db.execute(select(Village))).scalars()}
    lo, hi = _day_start(d1), _day_start(d2 + timedelta(days=1))
    requested = (await db.execute(select(func.count()).where(Feedback.origin == FeedbackOrigin.auto, Feedback.requested_at >= lo,
                                                             Feedback.requested_at < hi))).scalar() or 0
    answered = (await db.execute(select(func.count()).where(Feedback.origin == FeedbackOrigin.auto, Feedback.state == FeedbackState.received,
                                                            Feedback.requested_at >= lo, Feedback.requested_at < hi))).scalar() or 0
    sc = Counter(r.sentiment.value for r in rows if r.sentiment)
    totals = {"requested": requested, "received": len(rows), "response_rate": round(answered / requested, 3) if requested else None,
              "avg_rating": _avg([r.rating for r in rows if r.rating]), "positive": sc["positive"], "neutral": sc["neutral"],
              "negative": sc["negative"]}
    by_service = _breakdown(rows, lambda r: r.service_code, snames, bk["svc"], bk["svc_rev"])
    by_village = _breakdown(rows, lambda r: str(r.village_id) if r.village_id else None, vnames, bk["vil"], bk["vil_rev"])
    tags = Counter(t for r in rows for t in (r.tags or []))
    weeks: dict[str, list[Feedback]] = defaultdict(list)
    for r in rows:
        y, w, _ = r.received_at.astimezone(IST).isocalendar()
        weeks[f"{y}-W{w:02d}"].append(r)
    trend = [{"week": k, "avg_rating": _avg([r.rating for r in v if r.rating]), "count": len(v)} for k, v in sorted(weeks.items())]
    chans = Counter(r.channel.value for r in rows if r.channel)
    focus = _focus(totals, rows, prev_rows, by_service, by_village, bk, prev_bk, snames, vnames)
    return {"range": rng, "date_from": d1, "date_to": d2, "totals": totals, "by_service": by_service, "by_village": by_village,
            "tag_counts": [{"tag": t, "count": c} for t, c in tags.most_common()], "weekly_trend": trend,
            "channels": [{"channel": c, "count": n} for c, n in chans.most_common()], "focus_areas": focus}


def _focus(totals, rows, prev_rows, by_service, by_village, bk, prev_bk, snames, vnames) -> list[dict]:
    out: list[dict] = []

    def add(kind, sev, title, detail, service_code=None, village_id=None):
        out.append({"kind": kind, "severity": sev, "title": title, "detail": detail, "service_code": service_code, "village_id": village_id})

    rr = totals["response_rate"]
    if rr is not None and totals["requested"] >= 3 and rr < 0.4:
        add("low_response_rate", "medium", f"Only {round(rr * 100)}% of farmers answer our feedback request",
            f"{totals['requested']} requests sent. Try a call to the farmers who did not reply.")
    rated = [s for s in by_service if s["avg_rating"] is not None and s["feedback_count"] >= 2]
    if rated:
        low = min(rated, key=lambda s: s["avg_rating"])
        if low["avg_rating"] < 4:
            tg = f" Most common complaint: {low['top_tags'][0]['tag']}." if low["top_tags"] else ""
            add("low_rating_service", "high" if low["avg_rating"] < 3 else "medium",
                f"{low['name']} is rated lowest ({low['avg_rating']} of 5)", f"{low['feedback_count']} answers.{tg}", low["key"])
    delays: dict[str, int] = Counter(str(r.village_id) for r in rows if r.village_id and "delay" in (r.tags or []))
    if delays:
        vid, n = delays.most_common(1)[0]
        if n >= 2:
            add("village_delay", "high" if n >= 4 else "medium", f"{vnames.get(vid, 'A village')} has the most delay complaints ({n})",
                "Check dispatch timing and travel distance for this village.", village_id=vid)
    prev_avg: dict[str, list[int]] = defaultdict(list)
    for r in prev_rows:
        if r.rating and r.service_code:
            prev_avg[r.service_code].append(r.rating)
    price_neg: Counter = Counter(r.service_code for r in rows if r.service_code and "price" in (r.tags or []) and r.sentiment
                                 and r.sentiment.value != "positive")
    for s in by_service:
        k = s["key"]
        before, now_ = prev_bk["svc"].get(k, 0), bk["svc"].get(k, 0)
        if price_neg[k] >= 1 and before > 0 and now_ < before:
            add("price_and_falling_bookings", "high", f"{s['name']}: price complaints and bookings fell ({before} to {now_})",
                f"{price_neg[k]} price complaint(s). Review the rate or the discount for this service.", k)
        elif before >= 3 and now_ <= before / 2:
            add("falling_bookings", "medium", f"{s['name']} bookings dropped ({before} to {now_})", "Ask recent farmers why they did not book.", k)
        old = _avg(prev_avg.get(k, []))
        if old is not None and s["avg_rating"] is not None and s["feedback_count"] >= 2 and old - s["avg_rating"] >= 0.5:
            add("falling_rating", "medium", f"{s['name']} rating is falling ({old} to {s['avg_rating']})", "Compared with the previous period.", k)
    if totals["received"] >= 5 and totals["negative"] / totals["received"] >= 0.3:
        add("negative_share", "high", f"{round(100 * totals['negative'] / totals['received'])}% of feedback is negative",
            "Read the negative responses first.")
    order = {"high": 0, "medium": 1, "low": 2}
    return sorted(out, key=lambda f: order[f["severity"]])
