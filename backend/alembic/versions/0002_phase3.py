"""phase 3: lockout columns, OTP lock, weather hold affected list

Revision ID: 0002
Revises: 0001
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = '0002'
down_revision = '0001'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column('staff_user', sa.Column('failed_logins', sa.BigInteger(), server_default='0', nullable=False))
    op.add_column('staff_user', sa.Column('locked_until', sa.DateTime(timezone=True), nullable=True))
    op.add_column('job', sa.Column('otp_locked_until', sa.DateTime(timezone=True), nullable=True))
    op.add_column('weather_hold', sa.Column('affected', postgresql.JSONB(astext_type=sa.Text()), server_default='[]', nullable=False))


def downgrade() -> None:
    op.drop_column('weather_hold', 'affected')
    op.drop_column('job', 'otp_locked_until')
    op.drop_column('staff_user', 'locked_until')
    op.drop_column('staff_user', 'failed_logins')
