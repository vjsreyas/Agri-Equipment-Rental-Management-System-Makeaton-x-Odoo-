"""Farmer feedback (auto WhatsApp + manual call/walk-in)."""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import ARRAY, UUID

revision = "0008"
down_revision = "0007"
branch_labels = None
depends_on = None


def upgrade() -> None:
    fk = lambda t: sa.ForeignKey(f"{t}.id")  # noqa: E731
    op.create_table(
        "feedback",
        sa.Column("id", UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("farmer_id", UUID(as_uuid=True), fk("farmer"), index=True),
        sa.Column("phone", sa.String(), index=True),
        sa.Column("booking_id", UUID(as_uuid=True), fk("booking"), index=True),
        sa.Column("job_id", UUID(as_uuid=True), fk("job")),
        sa.Column("service_code", sa.String()),
        sa.Column("village_id", UUID(as_uuid=True), fk("village")),
        sa.Column("channel", sa.String(32)),
        sa.Column("origin", sa.String(32), nullable=False),
        sa.Column("state", sa.String(32), nullable=False),
        sa.Column("rating", sa.SmallInteger()),
        sa.Column("text", sa.String()),
        sa.Column("transcript", sa.String()),
        sa.Column("media_key", sa.String()),
        sa.Column("sentiment", sa.String(32)),
        sa.Column("tags", ARRAY(sa.String()), nullable=False, server_default="{}"),
        sa.Column("summary", sa.String()),
        sa.Column("requested_at", sa.DateTime(timezone=True)),
        sa.Column("received_at", sa.DateTime(timezone=True)),
        sa.Column("recorded_by", UUID(as_uuid=True), fk("staff_user")),
        sa.CheckConstraint("rating IS NULL OR rating BETWEEN 1 AND 5", name="feedback_rating_range"),
    )
    op.create_index("ix_feedback_received", "feedback", ["state", "received_at"])
    op.create_index("ix_feedback_service", "feedback", ["service_code"])
    op.create_index("uq_feedback_job_auto", "feedback", ["job_id"], unique=True, postgresql_where=sa.text("origin = 'auto' AND job_id IS NOT NULL"))
    op.execute("""
        DO $$ BEGIN
            IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dharti_app') THEN
                GRANT SELECT, INSERT, UPDATE, DELETE ON feedback TO dharti_app;
            END IF;
        END $$;
    """)


def downgrade() -> None:
    op.drop_table("feedback")
