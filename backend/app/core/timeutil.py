from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo

IST = ZoneInfo("Asia/Kolkata")


def utcnow() -> datetime:
    return datetime.now(UTC)


def ist_at(d: date, hhmm: str) -> datetime:
    h, m = (int(x) for x in hhmm.split(":"))
    return datetime.combine(d, time(h, m), IST).astimezone(UTC)


def ist_date(dt: datetime) -> date:
    return dt.astimezone(IST).date()


def ist_today() -> date:
    return ist_date(utcnow())


def days(d1: date, d2: date):
    while d1 <= d2:
        yield d1
        d1 += timedelta(days=1)


def fmt_ist(dt: datetime, f: str = "%d/%m/%Y %H:%M") -> str:
    return dt.astimezone(IST).strftime(f)
