"""Derive converted acres and invoice totals from their source values."""

from alembic import op
import sqlalchemy as sa

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        DO $$ BEGIN
            IF EXISTS (
                SELECT 1 FROM invoice i
                LEFT JOIN (SELECT invoice_id, sum(amount_paise) AS total FROM invoice_line GROUP BY invoice_id) l
                    ON l.invoice_id = i.id
                WHERE i.total_paise IS DISTINCT FROM coalesce(l.total, 0)
            ) THEN
                RAISE EXCEPTION 'Invoice totals differ from posted lines. Reconcile the invoices before upgrading.';
            END IF;
        END $$
    """)
    op.drop_column("invoice", "total_paise")
    for table, area, factor in (
        ("field", "raw_area", "district_factor"),
        ("request", "area_value", "land_factor"),
    ):
        op.alter_column(table, area, type_=sa.Numeric())
        op.alter_column(table, "acres", new_column_name="acres_override", nullable=True)
        # Keep inherited area and any historical difference caused by source values
        # previously being rounded at storage time.
        op.execute(f"UPDATE {table} SET acres_override = NULL WHERE acres_override = round({area} * {factor}, 3)")


def downgrade() -> None:
    for table, area, factor in (
        ("field", "raw_area", "district_factor"),
        ("request", "area_value", "land_factor"),
    ):
        op.execute(f"UPDATE {table} SET acres_override = round({area} * {factor}, 3) WHERE acres_override IS NULL")
        op.alter_column(table, "acres_override", new_column_name="acres", nullable=table == "request")
        op.alter_column(table, area, type_=sa.Numeric(10, 3))
    op.add_column("invoice", sa.Column("total_paise", sa.BigInteger(), nullable=True))
    op.execute("""
        UPDATE invoice i SET total_paise =
            coalesce((SELECT sum(l.amount_paise) FROM invoice_line l WHERE l.invoice_id = i.id), 0)
    """)
    op.alter_column("invoice", "total_paise", nullable=False)
