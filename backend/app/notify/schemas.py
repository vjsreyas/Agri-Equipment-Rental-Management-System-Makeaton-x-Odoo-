from datetime import datetime
from uuid import UUID

from app.core.common import ID_FARMER, ID_GENERIC, TS
from app.core.enums import OutboxState, TemplateKey
from app.core.schema import F, O, Schema, ex


class MessageOut(Schema):
    model_config = ex({"id": ID_GENERIC, "farmer_id": ID_FARMER, "to_phone": "+919826012345", "template": "ack",
                       "body": "आपका अनुरोध मिल गया (AG-1042)। अभी बुकिंग पक्की नहीं है, हमारी टीम जल्द पुष्टि करेगी।",
                       "state": "sent", "attempts": 1, "created_at": TS, "sent_at": TS, "last_error": None})
    id: UUID = F("Outbox message id.")
    farmer_id: UUID | None = O("Farmer, if known.")
    to_phone: str = F("Recipient phone.")
    template: TemplateKey = F("Template used.")
    body: str = F("Rendered Hindi text.")
    state: OutboxState = F("Delivery state.")
    attempts: int = F("Send attempts so far.")
    created_at: datetime = F("Queued at.")
    sent_at: datetime | None = O("Sent at.")
    last_error: str | None = O("Last delivery error.")
