from typing import Any

from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Entity


class Setting(Entity):
    __tablename__ = "setting"
    key: Mapped[str] = mapped_column(unique=True)
    value: Mapped[Any]
