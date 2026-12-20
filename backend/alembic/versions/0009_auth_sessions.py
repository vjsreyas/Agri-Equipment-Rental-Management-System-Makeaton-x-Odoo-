"""Refresh-token sessions (rotation + revocation) and forced password change for weak defaults."""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID

revision = "0009"
down_revision = "0008"
branch_labels = None
depends_on = None

WEAK = ("owner123", "manager123", "mechanic123", "admin123", "password", "pw123456")


def upgrade() -> None:
    op.add_column("staff_user", sa.Column("must_change_password", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.create_table(
        "auth_session",
        sa.Column("id", UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("user_id", UUID(as_uuid=True), sa.ForeignKey("staff_user.id"), nullable=False, index=True),
        sa.Column("refresh_hash", sa.String(), nullable=False),
        sa.Column("prev_refresh_hash", sa.String()),
        sa.Column("prev_valid_until", sa.DateTime(timezone=True)),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True)),
        sa.Column("last_used_at", sa.DateTime(timezone=True)),
        sa.Column("ip", sa.String()),
        sa.Column("user_agent", sa.String()),
    )
    op.execute("""
        DO $$ BEGIN
            IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dharti_app') THEN
                GRANT SELECT, INSERT, UPDATE, DELETE ON auth_session TO dharti_app;
            END IF;
        END $$;""")
    import bcrypt
    conn = op.get_bind()
    for uid, ph in conn.execute(sa.text("SELECT id, password_hash FROM staff_user WHERE password_hash IS NOT NULL")).all():
        if any(bcrypt.checkpw(w.encode(), ph.encode()) for w in WEAK):
            conn.execute(sa.text("UPDATE staff_user SET must_change_password = true WHERE id = :i"), {"i": uid})


def downgrade() -> None:
    op.drop_table("auth_session")
    op.drop_column("staff_user", "must_change_password")
