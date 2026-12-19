"""Retire fuel logging and unused payroll and reporting objects."""

from alembic import op
import sqlalchemy as sa

from app.core.sql_baseline import POST

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("DROP VIEW v_machine_economics")
    op.execute("DROP VIEW v_utilisation")
    op.drop_table("fuel_allocation")
    op.execute("DROP FUNCTION check_fuel_allocation()")
    op.drop_table("fuel_entry")
    op.drop_table("pay_period_line")
    op.execute("DELETE FROM idempotency_key WHERE route IN ('POST /api/v1/op/fuel', 'fuel')")


def downgrade() -> None:
    # The schema can be restored. Removed fuel and unused payroll rows require a backup.
    op.create_table('pay_period_line',
    sa.Column('operator_id', sa.UUID(), nullable=False),
    sa.Column('period_start', sa.Date(), nullable=False),
    sa.Column('period_end', sa.Date(), nullable=False),
    sa.Column('hours', sa.Numeric(precision=8, scale=2), nullable=False),
    sa.Column('overtime_hours', sa.Numeric(precision=8, scale=2), nullable=False),
    sa.Column('amount_paise', sa.BigInteger(), nullable=False),
    sa.Column('id', sa.UUID(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['operator_id'], ['resource.id'], name=op.f('fk_pay_period_line_operator_id_resource')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_pay_period_line')),
    sa.UniqueConstraint('operator_id', 'period_start', 'period_end', name=op.f('uq_pay_period_line_operator_id_period_start_period_end'))
    )
    op.create_table('fuel_entry',
    sa.Column('resource_id', sa.UUID(), nullable=False),
    sa.Column('operator_id', sa.UUID(), nullable=True),
    sa.Column('job_id', sa.UUID(), nullable=True),
    sa.Column('litres', sa.Numeric(precision=8, scale=2), nullable=False),
    sa.Column('price_paise', sa.BigInteger(), nullable=False),
    sa.Column('total_paise', sa.BigInteger(), nullable=False),
    sa.Column('meter', sa.Numeric(precision=10, scale=1), nullable=True),
    sa.Column('receipt_key', sa.String(), nullable=True),
    sa.Column('filled_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('unusual', sa.Boolean(), nullable=False),
    sa.Column('client_key', sa.String(), nullable=True),
    sa.Column('id', sa.UUID(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['job_id'], ['job.id'], name=op.f('fk_fuel_entry_job_id_job')),
    sa.ForeignKeyConstraint(['operator_id'], ['resource.id'], name=op.f('fk_fuel_entry_operator_id_resource')),
    sa.ForeignKeyConstraint(['resource_id'], ['resource.id'], name=op.f('fk_fuel_entry_resource_id_resource')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_fuel_entry')),
    sa.UniqueConstraint('client_key', name=op.f('uq_fuel_entry_client_key'))
    )
    op.create_index(op.f('ix_fuel_entry_resource_id'), 'fuel_entry', ['resource_id'], unique=False)
    op.create_table('fuel_allocation',
    sa.Column('fuel_entry_id', sa.UUID(), nullable=False),
    sa.Column('job_id', sa.UUID(), nullable=False),
    sa.Column('share', sa.Numeric(precision=7, scale=6), nullable=False),
    sa.Column('amount_paise', sa.BigInteger(), nullable=False),
    sa.Column('id', sa.UUID(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['fuel_entry_id'], ['fuel_entry.id'], name=op.f('fk_fuel_allocation_fuel_entry_id_fuel_entry')),
    sa.ForeignKeyConstraint(['job_id'], ['job.id'], name=op.f('fk_fuel_allocation_job_id_job')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_fuel_allocation')),
    sa.UniqueConstraint('fuel_entry_id', 'job_id', name=op.f('uq_fuel_allocation_fuel_entry_id_job_id'))
    )
    op.create_index(op.f('ix_fuel_allocation_fuel_entry_id'), 'fuel_allocation', ['fuel_entry_id'], unique=False)
    op.create_index(op.f('ix_fuel_allocation_job_id'), 'fuel_allocation', ['job_id'], unique=False)
    prefixes = (
        "CREATE FUNCTION check_fuel_allocation(",
        "CREATE CONSTRAINT TRIGGER fuel_allocation_sum ",
        "CREATE VIEW v_machine_economics ",
        "CREATE VIEW v_utilisation ",
    )
    for statement in POST:
        if statement.startswith(prefixes):
            op.execute(statement)
    op.execute("""
        DO $$ BEGIN
            IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dharti_app') THEN
                GRANT SELECT, INSERT, UPDATE, DELETE ON fuel_entry, fuel_allocation, pay_period_line TO dharti_app;
                GRANT SELECT ON v_machine_economics, v_utilisation TO dharti_app;
            END IF;
        END $$
    """)
