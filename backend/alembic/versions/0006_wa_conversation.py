"""WhatsApp dialogue state for farmer onboarding and slot choice."""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB, UUID

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "wa_conversation",
        sa.Column("id", UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("phone", sa.String(), nullable=False, unique=True),
        sa.Column("step", sa.String(), nullable=False),
        sa.Column("data", JSONB(), nullable=False, server_default="{}"),
    )
    op.add_column("inbound_event", sa.Column("transcript", sa.String(), nullable=True))
    op.execute("""
        DO $$ BEGIN
            IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dharti_app') THEN
                GRANT SELECT, INSERT, UPDATE, DELETE ON wa_conversation TO dharti_app;
            END IF;
        END $$;
    """)


def downgrade() -> None:
    op.drop_table("wa_conversation")
    op.drop_column("inbound_event", "transcript")
