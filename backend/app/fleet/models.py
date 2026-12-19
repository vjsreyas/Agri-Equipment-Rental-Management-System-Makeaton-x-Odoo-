import uuid
from decimal import Decimal

from sqlalchemy import ForeignKey, Numeric, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import E, Entity
from app.core.enums import ResourceKind, ResourceStatus


class Resource(Entity):
    __tablename__ = "resource"
    kind: Mapped[ResourceKind] = mapped_column(E(ResourceKind), index=True)
    code: Mapped[str] = mapped_column(unique=True)
    name: Mapped[str]
    specs: Mapped[dict] = mapped_column(default=dict)
    engine_hours: Mapped[Decimal] = mapped_column(Numeric(10, 1), default=0)
    status: Mapped[ResourceStatus] = mapped_column(E(ResourceStatus), default=ResourceStatus.active)


class Compatibility(Entity):
    __tablename__ = "compatibility"
    tractor_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("resource.id"))
    implement_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("resource.id"))
    __table_args__ = (UniqueConstraint("tractor_id", "implement_id"),)


class OperatorAuth(Entity):
    __tablename__ = "operator_auth"
    operator_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("resource.id"))
    resource_kind: Mapped[ResourceKind] = mapped_column(E(ResourceKind))
    __table_args__ = (UniqueConstraint("operator_id", "resource_kind"),)
