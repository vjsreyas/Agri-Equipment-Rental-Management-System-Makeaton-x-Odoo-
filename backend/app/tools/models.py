import uuid
from datetime import datetime

from sqlalchemy import ForeignKey, Index, text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import E, Entity
from app.core.enums import ToolCondition


class ToolCheckout(Entity):
    __tablename__ = "tool_checkout"
    tool_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("resource.id"))
    farmer_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("farmer.id"), index=True)
    out_at: Mapped[datetime]
    due_at: Mapped[datetime]
    in_at: Mapped[datetime | None]
    condition_out: Mapped[ToolCondition] = mapped_column(E(ToolCondition))
    condition_in: Mapped[ToolCondition | None] = mapped_column(E(ToolCondition))
    photo_out_key: Mapped[str | None]
    photo_in_key: Mapped[str | None]
    rate_paise: Mapped[int]
    deposit_paise: Mapped[int]
    damage_paise: Mapped[int] = mapped_column(default=0)
    damage_agreed: Mapped[bool] = mapped_column(default=False)
    out_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("staff_user.id"))
    in_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("staff_user.id"))
    __table_args__ = (Index("uq_tool_open_checkout", "tool_id", unique=True, postgresql_where=text("in_at IS NULL")),)
