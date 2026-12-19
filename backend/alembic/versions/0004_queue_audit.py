"""Store queue override history in the append-only audit log."""

from alembic import op
import sqlalchemy as sa

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Both writes used the same transaction timestamp. Preserve the original
    # audit event ID when enriching it, and the public override ID in its data.
    op.execute("ALTER TABLE audit_event DISABLE TRIGGER audit_event_insert_only")
    op.execute("""
        WITH overrides AS (
            SELECT q.*, row_number() OVER (
                PARTITION BY booking_id, actor_id, created_at, from_rank, to_rank
                ORDER BY id
            ) AS n
            FROM queue_override q
        ), audit AS (
            SELECT e.*, row_number() OVER (
                PARTITION BY entity_id, actor_id, created_at, "before"->>'position', "after"->>'position'
                ORDER BY id
            ) AS n
            FROM audit_event e
            WHERE e.entity = 'booking' AND e.action = 'queue.overridden'
        )
        UPDATE audit_event e
        SET "after" = a."after" || jsonb_build_object(
            'override_id', q.id, 'from_position', q.from_rank, 'to_position', q.to_rank,
            'reason_code', q.reason_code, 'note', q.note
        )
        FROM overrides q JOIN audit a ON a.entity_id = q.booking_id AND a.actor_id = q.actor_id
            AND a.created_at = q.created_at AND a."before"->>'position' = q.from_rank::text
            AND a."after"->>'position' = q.to_rank::text AND a.n = q.n
        WHERE e.id = a.id
    """)
    op.execute("""
        INSERT INTO audit_event (id, actor_id, actor_role, entity, entity_id, action, "before", "after",
                                 reason, created_at, updated_at)
        SELECT q.id, q.actor_id, u.role, 'booking', q.booking_id, 'queue.overridden',
               jsonb_build_object('position', q.from_rank),
               jsonb_build_object('position', q.to_rank, 'override_id', q.id, 'from_position', q.from_rank,
                                  'to_position', q.to_rank, 'reason_code', q.reason_code, 'note', q.note),
               q.reason_code || ': ' || q.note, q.created_at, q.updated_at
        FROM queue_override q JOIN staff_user u ON u.id = q.actor_id
        WHERE NOT EXISTS (
            SELECT 1 FROM audit_event e WHERE e.entity = 'booking' AND e.action = 'queue.overridden'
                AND e.entity_id = q.booking_id AND e."after"->>'override_id' = q.id::text
        )
    """)
    op.execute("ALTER TABLE audit_event ENABLE TRIGGER audit_event_insert_only")
    op.drop_table("queue_override")


def downgrade() -> None:
    op.create_table('queue_override',
    sa.Column('booking_id', sa.UUID(), nullable=False),
    sa.Column('from_rank', sa.Integer(), nullable=False),
    sa.Column('to_rank', sa.Integer(), nullable=False),
    sa.Column('reason_code', sa.Enum('medical_urgency', 'crop_loss_risk', 'pre_agreed_group_slot', 'staff_error', name='queueoverridereason', native_enum=False, length=32), nullable=False),
    sa.Column('note', sa.String(), nullable=False),
    sa.Column('actor_id', sa.UUID(), nullable=False),
    sa.Column('id', sa.UUID(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['actor_id'], ['staff_user.id'], name=op.f('fk_queue_override_actor_id_staff_user')),
    sa.ForeignKeyConstraint(['booking_id'], ['booking.id'], name=op.f('fk_queue_override_booking_id_booking')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_queue_override'))
    )
    op.create_index(op.f('ix_queue_override_booking_id'), 'queue_override', ['booking_id'], unique=False)
    op.execute("""
        INSERT INTO queue_override (id, booking_id, actor_id, from_rank, to_rank, reason_code, note, created_at, updated_at)
        SELECT coalesce((e."after"->>'override_id')::uuid, e.id),
               e.entity_id, e.actor_id, (e."after"->>'from_position')::integer, (e."after"->>'to_position')::integer,
               e."after"->>'reason_code', e."after"->>'note', e.created_at, e.updated_at
        FROM audit_event e JOIN booking b ON b.id = e.entity_id JOIN staff_user u ON u.id = e.actor_id
        WHERE e.entity = 'booking' AND e.action = 'queue.overridden' AND e."after" ? 'reason_code'
    """)
    op.execute("""
        CREATE TRIGGER queue_override_insert_only BEFORE UPDATE OR DELETE ON queue_override
        FOR EACH ROW EXECUTE FUNCTION forbid_mutation()
    """)
    op.execute("""
        DO $$ BEGIN
            IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dharti_app') THEN
                GRANT SELECT, INSERT ON queue_override TO dharti_app;
            END IF;
        END $$
    """)
