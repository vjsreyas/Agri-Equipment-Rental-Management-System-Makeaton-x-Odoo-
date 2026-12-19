"""Public legal pages (privacy policy, terms, data deletion) for the WhatsApp/Meta app review. Served outside /api/v1."""
from html import escape

from fastapi import APIRouter
from fastapi.responses import HTMLResponse

from app.core.config import settings

router = APIRouter(include_in_schema=False)
NAME = "Dharti Agri Rentals"

PAGES = {
    "privacy": ("Privacy Policy", [
        ("What we collect", "When you message us on WhatsApp or call us, we store your phone number, name, village, field details, "
         "the text or voice note you send, and records of the services we provide to you (bookings, jobs, bills and payments)."),
        ("How we use it", "We use this information only to understand your request, schedule and carry out farm-machinery or tool rental, "
         "send you booking, bill and reminder messages, and keep our accounts. Voice notes are converted to text by a speech service "
         "and read by an AI model to fill a booking form. A staff member checks the result before anything is booked."),
        ("Who we share it with", "We do not sell your data. It is processed by service providers that we use to run the service: "
         "Meta (WhatsApp), OpenAI (speech-to-text and text understanding) and our hosting and storage providers."),
        ("How long we keep it", "Billing and payment records are kept as long as the law and our accounts require. "
         "Other data is kept while you use our service and removed when you ask us to delete it."),
        ("Your choices", "You can ask to see, correct or delete your data at any time. See the Data Deletion page."),
    ]),
    "terms": ("Terms of Service", [
        ("Service", f"{NAME} rents farm machinery and tools and provides related field services. Requests sent on WhatsApp or by phone "
         "are bookings only after we confirm them to you."),
        ("Prices and payment", "Prices follow our current tariff. Bills are based on the meter or area recorded and confirmed with you. "
         "Payment is due as stated on the bill. Deposits for tools are returned after check-in, less any damage we agree with you."),
        ("Your responsibilities", "Give accurate details, be available at the agreed time, and return rented tools on the agreed date and in "
         "the condition you received them."),
        ("Messages", "By messaging us you agree that we may reply on WhatsApp with booking, bill and reminder messages related to your requests."),
        ("Liability", "We take care in providing the service, but we are not liable for losses outside our reasonable control, such as weather."),
        ("Changes", "We may update these terms. Continued use of the service means you accept the current version."),
    ]),
    "data-deletion": ("Data Deletion", [
        ("How to request deletion", "Send us a WhatsApp message from your registered number saying \"delete my data\", or contact us using the "
         "details below. We will confirm your identity from your phone number."),
        ("What happens next", "We delete your profile, messages and voice notes within 30 days. Billing and payment records that we must keep by "
         "law are retained but are no longer linked to your name where possible."),
    ]),
}


def render(slug: str) -> str:
    title, sections = PAGES[slug]
    body = "".join(f"<h2>{escape(h)}</h2><p>{escape(p)}</p>" for h, p in sections)
    contact = settings.legal_contact or "the WhatsApp number you used to message us"
    return (f"<!doctype html><html lang='en'><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'>"
            f"<title>{escape(title)} - {NAME}</title><style>body{{font-family:system-ui,sans-serif;max-width:720px;margin:2rem auto;padding:0 1rem;"
            f"line-height:1.55;color:#17211C}}h1{{color:#163F2E}}</style></head><body><h1>{escape(title)}</h1><p><i>{NAME}</i></p>{body}"
            f"<h2>Contact</h2><p>{escape(contact)}</p></body></html>")


def _page(slug: str):
    async def view() -> HTMLResponse:
        return HTMLResponse(render(slug))
    return view


for _slug in PAGES:
    router.add_api_route(f"/legal/{_slug}", _page(_slug), methods=["GET"])
