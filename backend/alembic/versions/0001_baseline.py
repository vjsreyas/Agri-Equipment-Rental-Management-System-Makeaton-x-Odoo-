'baseline\n\nRevision ID: 0001\nRevises: \n'
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from app.core.sql_baseline import DROP_POST, DROP_PRE, POST, PRE

revision = '0001'
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    for q in PRE:
        op.execute(q)
    op.create_table('audit_event',
    sa.Column('actor_id', sa.UUID(), nullable=True),
    sa.Column('actor_role', sa.String(), nullable=True),
    sa.Column('entity', sa.String(), nullable=False),
    sa.Column('entity_id', sa.UUID(), nullable=True),
    sa.Column('action', sa.String(), nullable=False),
    sa.Column('before', postgresql.JSONB(astext_type=sa.Text()), nullable=True),
    sa.Column('after', postgresql.JSONB(astext_type=sa.Text()), nullable=True),
    sa.Column('reason', sa.String(), nullable=True),
    sa.Column('id', sa.UUID(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_audit_event'))
    )
    op.create_index(op.f('ix_audit_event_entity'), 'audit_event', ['entity'], unique=False)
    op.create_index(op.f('ix_audit_event_entity_id'), 'audit_event', ['entity_id'], unique=False)
    op.create_table('district_land_unit',
    sa.Column('district', sa.String(), nullable=False),
    sa.Column('unit', sa.Enum('acre', 'bigha', 'hectare', name='landunit', native_enum=False, length=32), nullable=False),
    sa.Column('acres_per_unit', sa.Numeric(precision=8, scale=4), nullable=False),
    sa.Column('id', sa.UUID(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_district_land_unit')),
    sa.UniqueConstraint('district', 'unit', name=op.f('uq_district_land_unit_district_unit'))
    )
    op.create_table('farmer_group',
    sa.Column('name', sa.String(), nullable=False),
    sa.Column('leader_farmer_id', sa.UUID(), nullable=True),
    sa.Column('agreed_rate_rules', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
    sa.Column('id', sa.UUID(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_farmer_group'))
    )
    op.create_table('idempotency_key',
    sa.Column('key', sa.String(), nullable=False),
    sa.Column('route', sa.String(), nullable=False),
    sa.Column('actor_id', sa.UUID(), nullable=True),
    sa.Column('request_hash', sa.String(), nullable=False),
    sa.Column('status_code', sa.BigInteger(), nullable=True),
    sa.Column('response_body', postgresql.JSONB(astext_type=sa.Text()), nullable=True),
    sa.Column('response_hash', sa.String(), nullable=True),
    sa.Column('id', sa.UUID(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_idempotency_key')),
    sa.UniqueConstraint('key', name=op.f('uq_idempotency_key_key'))
    )
    op.create_table('inbound_event',
    sa.Column('source', sa.Enum('whatsapp_text', 'whatsapp_voice', 'missed_call', 'voice_call', 'walk_in', 'phone_entry', name='inboundsource', native_enum=False, length=32), nullable=False),
    sa.Column('provider_msg_id', sa.String(), nullable=False),
    sa.Column('phone', sa.String(), nullable=True),
    sa.Column('payload', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
    sa.Column('media_key', sa.String(), nullable=True),
    sa.Column('received_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('status', sa.Enum('received', 'processing', 'linked', 'unhandled', 'failed', name='inboundstatus', native_enum=False, length=32), nullable=False),
    sa.Column('error', sa.String(), nullable=True),
    sa.Column('id', sa.UUID(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_inbound_event')),
    sa.UniqueConstraint('source', 'provider_msg_id', name=op.f('uq_inbound_event_source_provider_msg_id'))
    )
    op.create_index(op.f('ix_inbound_event_phone'), 'inbound_event', ['phone'], unique=False)
    op.create_index(op.f('ix_inbound_event_received_at'), 'inbound_event', ['received_at'], unique=False)
    op.create_table('job_queue',
    sa.Column('kind', sa.String(), nullable=False),
    sa.Column('payload', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
    sa.Column('run_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('state', sa.Enum('pending', 'running', 'done', 'failed', name='queuejobstate', native_enum=False, length=32), nullable=False),
    sa.Column('attempts', sa.BigInteger(), nullable=False),
    sa.Column('max_attempts', sa.BigInteger(), nullable=False),
    sa.Column('locked_by', sa.String(), nullable=True),
    sa.Column('locked_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('last_error', sa.String(), nullable=True),
    sa.Column('dedupe_key', sa.String(), nullable=True),
    sa.Column('id', sa.UUID(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_job_queue')),
    sa.UniqueConstraint('dedupe_key', name=op.f('uq_job_queue_dedupe_key'))
    )
    op.create_index('ix_job_queue_pick', 'job_queue', ['state', 'run_at'], unique=False)
    op.create_table('part',
    sa.Column('name', sa.String(), nullable=False),
    sa.Column('unit', sa.String(), nullable=False),
    sa.Column('reorder_level', sa.Integer(), nullable=False),
    sa.Column('unit_cost_paise', sa.BigInteger(), nullable=False),
    sa.Column('fits_kinds', sa.ARRAY(sa.String()), server_default='{}', nullable=False),
    sa.Column('per_service_qty', sa.Integer(), nullable=False),
    sa.Column('id', sa.UUID(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_part')),
    sa.UniqueConstraint('name', name=op.f('uq_part_name'))
    )
    op.create_table('resource',
    sa.Column('kind', sa.Enum('tractor', 'rotavator', 'seed_drill', 'combine', 'straw_reaper', 'operator', 'tool', name='resourcekind', native_enum=False, length=32), nullable=False),
    sa.Column('code', sa.String(), nullable=False),
    sa.Column('name', sa.String(), nullable=False),
    sa.Column('specs', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
    sa.Column('engine_hours', sa.Numeric(precision=10, scale=1), nullable=False),
    sa.Column('status', sa.Enum('active', 'down', 'retired', name='resourcestatus', native_enum=False, length=32), nullable=False),
    sa.Column('id', sa.UUID(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_resource')),
    sa.UniqueConstraint('code', name=op.f('uq_resource_code'))
    )
    op.create_index(op.f('ix_resource_kind'), 'resource', ['kind'], unique=False)
    op.create_table('service',
    sa.Column('code', sa.Enum('rotavator', 'seed_drill', 'combine', 'straw_reaper', 'small_tool', name='servicecode', native_enum=False, length=32), nullable=False),
    sa.Column('name', sa.String(), nullable=False),
    sa.Column('name_hi', sa.String(), nullable=False),
    sa.Column('bundle', sa.ARRAY(sa.String()), nullable=False),
    sa.Column('billing_unit', sa.Enum('hour', 'acre', 'day', name='billingunit', native_enum=False, length=32), nullable=False),
    sa.Column('work_rate_acres_per_hour', sa.Numeric(precision=6, scale=3), nullable=True),
    sa.Column('setup_minutes', sa.Integer(), nullable=False),
    sa.Column('active', sa.Boolean(), nullable=False),
    sa.Column('id', sa.UUID(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_service')),
    sa.UniqueConstraint('code', name=op.f('uq_service_code'))
    )
    op.create_table('setting',
    sa.Column('key', sa.String(), nullable=False),
    sa.Column('value', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
    sa.Column('id', sa.UUID(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_setting')),
    sa.UniqueConstraint('key', name=op.f('uq_setting_key'))
    )
    op.create_table('village',
    sa.Column('name', sa.String(), nullable=False),
    sa.Column('name_hi', sa.String(), nullable=True),
    sa.Column('district', sa.String(), nullable=False),
    sa.Column('lat', sa.Float(), nullable=False),
    sa.Column('lng', sa.Float(), nullable=False),
    sa.Column('id', sa.UUID(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_village')),
    sa.UniqueConstraint('name', 'district', name=op.f('uq_village_name_district'))
    )
    op.create_table('compatibility',
    sa.Column('tractor_id', sa.UUID(), nullable=False),
    sa.Column('implement_id', sa.UUID(), nullable=False),
    sa.Column('id', sa.UUID(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['implement_id'], ['resource.id'], name=op.f('fk_compatibility_implement_id_resource')),
    sa.ForeignKeyConstraint(['tractor_id'], ['resource.id'], name=op.f('fk_compatibility_tractor_id_resource')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_compatibility')),
    sa.UniqueConstraint('tractor_id', 'implement_id', name=op.f('uq_compatibility_tractor_id_implement_id'))
    )
    op.create_table('farmer',
    sa.Column('name', sa.String(), nullable=False),
    sa.Column('phone', sa.String(), nullable=False),
    sa.Column('village_id', sa.UUID(), nullable=True),
    sa.Column('language', sa.String(), server_default='hi', nullable=False),
    sa.Column('group_ids', sa.ARRAY(sa.UUID()), server_default='{}', nullable=False),
    sa.Column('id', sa.UUID(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['village_id'], ['village.id'], name=op.f('fk_farmer_village_id_village')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_farmer')),
    sa.UniqueConstraint('phone', name=op.f('uq_farmer_phone'))
    )
    op.create_index(op.f('ix_farmer_village_id'), 'farmer', ['village_id'], unique=False)
    op.create_table('loan_emi',
    sa.Column('resource_id', sa.UUID(), nullable=False),
    sa.Column('lender', sa.String(), nullable=False),
    sa.Column('emi_paise', sa.BigInteger(), nullable=False),
    sa.Column('due_day', sa.Integer(), nullable=False),
    sa.Column('start_on', sa.Date(), nullable=False),
    sa.Column('end_on', sa.Date(), nullable=True),
    sa.Column('paid_through', sa.Date(), nullable=True),
    sa.Column('id', sa.UUID(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['resource_id'], ['resource.id'], name=op.f('fk_loan_emi_resource_id_resource')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_loan_emi'))
    )
    op.create_index(op.f('ix_loan_emi_resource_id'), 'loan_emi', ['resource_id'], unique=False)
    op.create_table('operator_auth',
    sa.Column('operator_id', sa.UUID(), nullable=False),
    sa.Column('resource_kind', sa.Enum('tractor', 'rotavator', 'seed_drill', 'combine', 'straw_reaper', 'operator', 'tool', name='resourcekind', native_enum=False, length=32), nullable=False),
    sa.Column('id', sa.UUID(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['operator_id'], ['resource.id'], name=op.f('fk_operator_auth_operator_id_resource')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_operator_auth')),
    sa.UniqueConstraint('operator_id', 'resource_kind', name=op.f('uq_operator_auth_operator_id_resource_kind'))
    )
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
    op.create_table('service_plan',
    sa.Column('resource_id', sa.UUID(), nullable=False),
    sa.Column('interval_hours', sa.Numeric(precision=10, scale=1), nullable=True),
    sa.Column('interval_days', sa.Integer(), nullable=True),
    sa.Column('last_service_hours', sa.Numeric(precision=10, scale=1), nullable=False),
    sa.Column('last_service_on', sa.Date(), nullable=True),
    sa.Column('id', sa.UUID(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['resource_id'], ['resource.id'], name=op.f('fk_service_plan_resource_id_resource')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_service_plan')),
    sa.UniqueConstraint('resource_id', name=op.f('uq_service_plan_resource_id'))
    )
    op.create_table('staff_user',
    sa.Column('name', sa.String(), nullable=False),
    sa.Column('phone', sa.String(), nullable=False),
    sa.Column('email', sa.String(), nullable=True),
    sa.Column('role', sa.Enum('owner', 'manager', 'operator', 'mechanic', name='role', native_enum=False, length=32), nullable=False),
    sa.Column('password_hash', sa.String(), nullable=True),
    sa.Column('pin_hash', sa.String(), nullable=True),
    sa.Column('resource_id', sa.UUID(), nullable=True),
    sa.Column('language', sa.String(), server_default='en', nullable=False),
    sa.Column('active', sa.Boolean(), server_default='true', nullable=False),
    sa.Column('id', sa.UUID(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['resource_id'], ['resource.id'], name=op.f('fk_staff_user_resource_id_resource')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_staff_user')),
    sa.UniqueConstraint('email', name=op.f('uq_staff_user_email')),
    sa.UniqueConstraint('phone', name=op.f('uq_staff_user_phone')),
    sa.UniqueConstraint('resource_id', name=op.f('uq_staff_user_resource_id'))
    )
    op.create_table('subsidy_claim',
    sa.Column('resource_id', sa.UUID(), nullable=False),
    sa.Column('scheme', sa.String(), nullable=False),
    sa.Column('rate', sa.Numeric(precision=5, scale=4), nullable=False),
    sa.Column('amount_paise', sa.BigInteger(), nullable=False),
    sa.Column('state', sa.Enum('draft', 'submitted', 'under_review', 'approved', 'disbursed', 'rejected', name='subsidystate', native_enum=False, length=32), nullable=False),
    sa.Column('docs', sa.ARRAY(sa.String()), server_default='{}', nullable=False),
    sa.Column('submitted_on', sa.Date(), nullable=True),
    sa.Column('decided_on', sa.Date(), nullable=True),
    sa.Column('disbursed_on', sa.Date(), nullable=True),
    sa.Column('notes', sa.String(), nullable=True),
    sa.Column('id', sa.UUID(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['resource_id'], ['resource.id'], name=op.f('fk_subsidy_claim_resource_id_resource')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_subsidy_claim'))
    )
    op.create_table('tariff',
    sa.Column('service_id', sa.UUID(), nullable=False),
    sa.Column('season', sa.String(), nullable=False),
    sa.Column('rate_paise', sa.BigInteger(), nullable=False),
    sa.Column('deposit_paise', sa.BigInteger(), nullable=False),
    sa.Column('valid_from', sa.Date(), nullable=False),
    sa.Column('valid_to', sa.Date(), nullable=False),
    sa.Column('id', sa.UUID(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['service_id'], ['service.id'], name=op.f('fk_tariff_service_id_service')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_tariff'))
    )
    op.create_index(op.f('ix_tariff_service_id'), 'tariff', ['service_id'], unique=False)
    op.create_table('wage_rule',
    sa.Column('operator_id', sa.UUID(), nullable=False),
    sa.Column('per_hour_paise', sa.BigInteger(), nullable=False),
    sa.Column('per_day_paise', sa.BigInteger(), nullable=True),
    sa.Column('overtime_after_hours', sa.Numeric(precision=4, scale=1), nullable=False),
    sa.Column('overtime_multiplier', sa.Numeric(precision=4, scale=2), nullable=False),
    sa.Column('id', sa.UUID(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['operator_id'], ['resource.id'], name=op.f('fk_wage_rule_operator_id_resource')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_wage_rule')),
    sa.UniqueConstraint('operator_id', name=op.f('uq_wage_rule_operator_id'))
    )
    op.create_table('expense',
    sa.Column('resource_id', sa.UUID(), nullable=True),
    sa.Column('category', sa.String(), nullable=False),
    sa.Column('amount_paise', sa.BigInteger(), nullable=False),
    sa.Column('spent_on', sa.Date(), nullable=False),
    sa.Column('note', sa.String(), nullable=True),
    sa.Column('approved_by', sa.UUID(), nullable=True),
    sa.Column('id', sa.UUID(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['approved_by'], ['staff_user.id'], name=op.f('fk_expense_approved_by_staff_user')),
    sa.ForeignKeyConstraint(['resource_id'], ['resource.id'], name=op.f('fk_expense_resource_id_resource')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_expense'))
    )
    op.create_index(op.f('ix_expense_resource_id'), 'expense', ['resource_id'], unique=False)
    op.create_table('field',
    sa.Column('farmer_id', sa.UUID(), nullable=False),
    sa.Column('village_id', sa.UUID(), nullable=True),
    sa.Column('lineage_id', sa.UUID(), nullable=False),
    sa.Column('version', sa.BigInteger(), nullable=False),
    sa.Column('is_current', sa.Boolean(), nullable=False),
    sa.Column('label', sa.String(), nullable=True),
    sa.Column('raw_area', sa.Numeric(precision=10, scale=3), nullable=False),
    sa.Column('raw_unit', sa.Enum('acre', 'bigha', 'hectare', name='landunit', native_enum=False, length=32), nullable=False),
    sa.Column('district', sa.String(), nullable=False),
    sa.Column('district_factor', sa.Numeric(precision=8, scale=4), nullable=False),
    sa.Column('acres', sa.Numeric(precision=8, scale=3), nullable=False),
    sa.Column('lat', sa.Float(), nullable=True),
    sa.Column('lng', sa.Float(), nullable=True),
    sa.Column('crop_by_season', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
    sa.Column('id', sa.UUID(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['farmer_id'], ['farmer.id'], name=op.f('fk_field_farmer_id_farmer')),
    sa.ForeignKeyConstraint(['village_id'], ['village.id'], name=op.f('fk_field_village_id_village')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_field')),
    sa.UniqueConstraint('lineage_id', 'version', name=op.f('uq_field_lineage_id_version'))
    )
    op.create_index(op.f('ix_field_farmer_id'), 'field', ['farmer_id'], unique=False)
    op.create_index('uq_field_current', 'field', ['lineage_id'], unique=True, postgresql_where=sa.text('is_current'))
    op.create_table('invoice',
    sa.Column('number', sa.String(), server_default=sa.text("'INV-' || nextval('invoice_no_seq')"), nullable=False),
    sa.Column('farmer_id', sa.UUID(), nullable=False),
    sa.Column('state', sa.Enum('draft', 'posted', 'void', name='invoicestate', native_enum=False, length=32), nullable=False),
    sa.Column('payment_terms', sa.Enum('immediate', 'after_mandi', name='paymentterms', native_enum=False, length=32), nullable=False),
    sa.Column('issued_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('due_on', sa.Date(), nullable=True),
    sa.Column('total_paise', sa.BigInteger(), nullable=False),
    sa.Column('voided_by', sa.UUID(), nullable=True),
    sa.Column('void_reason', sa.String(), nullable=True),
    sa.Column('id', sa.UUID(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['farmer_id'], ['farmer.id'], name=op.f('fk_invoice_farmer_id_farmer')),
    sa.ForeignKeyConstraint(['voided_by'], ['staff_user.id'], name=op.f('fk_invoice_voided_by_staff_user')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_invoice')),
    sa.UniqueConstraint('number', name=op.f('uq_invoice_number'))
    )
    op.create_index(op.f('ix_invoice_farmer_id'), 'invoice', ['farmer_id'], unique=False)
    op.create_table('ledger_entry',
    sa.Column('account', sa.Enum('farmer_receivable', 'deposit', 'revenue', 'cash', 'upi', 'refund', 'writeoff', name='ledgeraccount', native_enum=False, length=32), nullable=False),
    sa.Column('farmer_id', sa.UUID(), nullable=True),
    sa.Column('resource_id', sa.UUID(), nullable=True),
    sa.Column('amount_paise', sa.BigInteger(), nullable=False),
    sa.Column('ref_type', sa.String(), nullable=False),
    sa.Column('ref_id', sa.UUID(), nullable=True),
    sa.Column('entry_group', sa.UUID(), nullable=False),
    sa.Column('actor_id', sa.UUID(), nullable=True),
    sa.Column('reason', sa.String(), nullable=True),
    sa.Column('reverses_id', sa.UUID(), nullable=True),
    sa.Column('id', sa.UUID(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['actor_id'], ['staff_user.id'], name=op.f('fk_ledger_entry_actor_id_staff_user')),
    sa.ForeignKeyConstraint(['farmer_id'], ['farmer.id'], name=op.f('fk_ledger_entry_farmer_id_farmer')),
    sa.ForeignKeyConstraint(['resource_id'], ['resource.id'], name=op.f('fk_ledger_entry_resource_id_resource')),
    sa.ForeignKeyConstraint(['reverses_id'], ['ledger_entry.id'], name=op.f('fk_ledger_entry_reverses_id_ledger_entry')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_ledger_entry')),
    sa.UniqueConstraint('reverses_id', name=op.f('uq_ledger_entry_reverses_id'))
    )
    op.create_index(op.f('ix_ledger_entry_account'), 'ledger_entry', ['account'], unique=False)
    op.create_index(op.f('ix_ledger_entry_farmer_id'), 'ledger_entry', ['farmer_id'], unique=False)
    op.create_table('outbox_message',
    sa.Column('to_phone', sa.String(), nullable=False),
    sa.Column('farmer_id', sa.UUID(), nullable=True),
    sa.Column('template', sa.Enum('ack', 'missed_call', 'clarify', 'confirmed', 'waitlisted', 'queue_position', 'operator_on_way', 'completed_bill', 'rescheduled', 'cancelled', 'otp', 'payment_received', 'due_reminder', 'delay_notice', 'straw_reaper_offer', 'tool_due_reminder', 'tool_overdue', name='templatekey', native_enum=False, length=32), nullable=False),
    sa.Column('params', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
    sa.Column('body', sa.String(), nullable=False),
    sa.Column('state', sa.Enum('pending', 'sending', 'sent', 'failed', name='outboxstate', native_enum=False, length=32), nullable=False),
    sa.Column('attempts', sa.BigInteger(), nullable=False),
    sa.Column('next_attempt_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('provider_msg_id', sa.String(), nullable=True),
    sa.Column('last_error', sa.String(), nullable=True),
    sa.Column('sent_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('dedupe_key', sa.String(), nullable=True),
    sa.Column('id', sa.UUID(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['farmer_id'], ['farmer.id'], name=op.f('fk_outbox_message_farmer_id_farmer')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_outbox_message')),
    sa.UniqueConstraint('dedupe_key', name=op.f('uq_outbox_message_dedupe_key'))
    )
    op.create_index(op.f('ix_outbox_message_farmer_id'), 'outbox_message', ['farmer_id'], unique=False)
    op.create_index('ix_outbox_pick', 'outbox_message', ['state', 'next_attempt_at'], unique=False)
    op.create_table('payment',
    sa.Column('farmer_id', sa.UUID(), nullable=False),
    sa.Column('method', sa.Enum('cash', 'upi', name='paymentmethod', native_enum=False, length=32), nullable=False),
    sa.Column('amount_paise', sa.BigInteger(), nullable=False),
    sa.Column('upi_ref', sa.String(), nullable=True),
    sa.Column('received_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('recorded_by', sa.UUID(), nullable=True),
    sa.Column('verified_by', sa.UUID(), nullable=True),
    sa.Column('verified_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('note', sa.String(), nullable=True),
    sa.Column('id', sa.UUID(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint('amount_paise > 0', name=op.f('ck_payment_positive')),
    sa.ForeignKeyConstraint(['farmer_id'], ['farmer.id'], name=op.f('fk_payment_farmer_id_farmer')),
    sa.ForeignKeyConstraint(['recorded_by'], ['staff_user.id'], name=op.f('fk_payment_recorded_by_staff_user')),
    sa.ForeignKeyConstraint(['verified_by'], ['staff_user.id'], name=op.f('fk_payment_verified_by_staff_user')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_payment'))
    )
    op.create_index(op.f('ix_payment_farmer_id'), 'payment', ['farmer_id'], unique=False)
    op.create_table('tool_checkout',
    sa.Column('tool_id', sa.UUID(), nullable=False),
    sa.Column('farmer_id', sa.UUID(), nullable=False),
    sa.Column('out_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('due_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('in_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('condition_out', sa.Enum('good', 'minor_wear', 'damaged', name='toolcondition', native_enum=False, length=32), nullable=False),
    sa.Column('condition_in', sa.Enum('good', 'minor_wear', 'damaged', name='toolcondition', native_enum=False, length=32), nullable=True),
    sa.Column('photo_out_key', sa.String(), nullable=True),
    sa.Column('photo_in_key', sa.String(), nullable=True),
    sa.Column('rate_paise', sa.BigInteger(), nullable=False),
    sa.Column('deposit_paise', sa.BigInteger(), nullable=False),
    sa.Column('damage_paise', sa.BigInteger(), nullable=False),
    sa.Column('damage_agreed', sa.Boolean(), nullable=False),
    sa.Column('out_by', sa.UUID(), nullable=True),
    sa.Column('in_by', sa.UUID(), nullable=True),
    sa.Column('id', sa.UUID(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['farmer_id'], ['farmer.id'], name=op.f('fk_tool_checkout_farmer_id_farmer')),
    sa.ForeignKeyConstraint(['in_by'], ['staff_user.id'], name=op.f('fk_tool_checkout_in_by_staff_user')),
    sa.ForeignKeyConstraint(['out_by'], ['staff_user.id'], name=op.f('fk_tool_checkout_out_by_staff_user')),
    sa.ForeignKeyConstraint(['tool_id'], ['resource.id'], name=op.f('fk_tool_checkout_tool_id_resource')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_tool_checkout'))
    )
    op.create_index(op.f('ix_tool_checkout_farmer_id'), 'tool_checkout', ['farmer_id'], unique=False)
    op.create_index('uq_tool_open_checkout', 'tool_checkout', ['tool_id'], unique=True, postgresql_where=sa.text('in_at IS NULL'))
    op.create_table('weather_hold',
    sa.Column('on_date', sa.Date(), nullable=False),
    sa.Column('village_ids', sa.ARRAY(sa.UUID()), nullable=False),
    sa.Column('note', sa.String(), nullable=True),
    sa.Column('approved', sa.Boolean(), nullable=False),
    sa.Column('actor_id', sa.UUID(), nullable=True),
    sa.Column('id', sa.UUID(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['actor_id'], ['staff_user.id'], name=op.f('fk_weather_hold_actor_id_staff_user')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_weather_hold'))
    )
    op.create_table('payment_allocation',
    sa.Column('payment_id', sa.UUID(), nullable=False),
    sa.Column('invoice_id', sa.UUID(), nullable=False),
    sa.Column('amount_paise', sa.BigInteger(), nullable=False),
    sa.Column('id', sa.UUID(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint('amount_paise > 0', name=op.f('ck_payment_allocation_positive')),
    sa.ForeignKeyConstraint(['invoice_id'], ['invoice.id'], name=op.f('fk_payment_allocation_invoice_id_invoice')),
    sa.ForeignKeyConstraint(['payment_id'], ['payment.id'], name=op.f('fk_payment_allocation_payment_id_payment')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_payment_allocation')),
    sa.UniqueConstraint('payment_id', 'invoice_id', name=op.f('uq_payment_allocation_payment_id_invoice_id'))
    )
    op.create_index(op.f('ix_payment_allocation_invoice_id'), 'payment_allocation', ['invoice_id'], unique=False)
    op.create_index(op.f('ix_payment_allocation_payment_id'), 'payment_allocation', ['payment_id'], unique=False)
    op.create_table('request',
    sa.Column('ref', sa.String(), server_default=sa.text("'AG-' || nextval('request_ref_seq')"), nullable=False),
    sa.Column('event_id', sa.UUID(), nullable=True),
    sa.Column('farmer_id', sa.UUID(), nullable=True),
    sa.Column('field_id', sa.UUID(), nullable=True),
    sa.Column('group_id', sa.UUID(), nullable=True),
    sa.Column('parent_request_id', sa.UUID(), nullable=True),
    sa.Column('merged_into_id', sa.UUID(), nullable=True),
    sa.Column('duplicate_of_id', sa.UUID(), nullable=True),
    sa.Column('origin_job_id', sa.UUID(), nullable=True),
    sa.Column('dedupe_key', sa.String(), nullable=True),
    sa.Column('source', sa.Enum('whatsapp_text', 'whatsapp_voice', 'missed_call', 'voice_call', 'walk_in', 'phone_entry', name='inboundsource', native_enum=False, length=32), nullable=False),
    sa.Column('phone', sa.String(), nullable=True),
    sa.Column('service_code', sa.Enum('rotavator', 'seed_drill', 'combine', 'straw_reaper', 'small_tool', name='servicecode', native_enum=False, length=32), nullable=True),
    sa.Column('village_id', sa.UUID(), nullable=True),
    sa.Column('crop', sa.String(), nullable=True),
    sa.Column('area_value', sa.Numeric(precision=10, scale=3), nullable=True),
    sa.Column('area_unit', sa.Enum('acre', 'bigha', 'hectare', name='landunit', native_enum=False, length=32), nullable=True),
    sa.Column('land_factor', sa.Numeric(precision=8, scale=4), nullable=True),
    sa.Column('acres', sa.Numeric(precision=8, scale=3), nullable=True),
    sa.Column('preferred_from', sa.Date(), nullable=True),
    sa.Column('preferred_to', sa.Date(), nullable=True),
    sa.Column('group_size', sa.BigInteger(), nullable=True),
    sa.Column('notes', sa.String(), nullable=True),
    sa.Column('transcript', sa.String(), nullable=True),
    sa.Column('extracted', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
    sa.Column('confidence', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
    sa.Column('missing_fields', sa.ARRAY(sa.String()), server_default='{}', nullable=False),
    sa.Column('state', sa.Enum('needs_review', 'ready', 'clarification_requested', 'converted', 'rejected', 'merged', name='requeststate', native_enum=False, length=32), nullable=False),
    sa.Column('received_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('reject_reason', sa.String(), nullable=True),
    sa.Column('id', sa.UUID(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['duplicate_of_id'], ['request.id'], name=op.f('fk_request_duplicate_of_id_request')),
    sa.ForeignKeyConstraint(['event_id'], ['inbound_event.id'], name=op.f('fk_request_event_id_inbound_event')),
    sa.ForeignKeyConstraint(['farmer_id'], ['farmer.id'], name=op.f('fk_request_farmer_id_farmer')),
    sa.ForeignKeyConstraint(['field_id'], ['field.id'], name=op.f('fk_request_field_id_field')),
    sa.ForeignKeyConstraint(['group_id'], ['farmer_group.id'], name=op.f('fk_request_group_id_farmer_group')),
    sa.ForeignKeyConstraint(['merged_into_id'], ['request.id'], name=op.f('fk_request_merged_into_id_request')),
    sa.ForeignKeyConstraint(['parent_request_id'], ['request.id'], name=op.f('fk_request_parent_request_id_request')),
    sa.ForeignKeyConstraint(['village_id'], ['village.id'], name=op.f('fk_request_village_id_village')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_request')),
    sa.UniqueConstraint('dedupe_key', name=op.f('uq_request_dedupe_key')),
    sa.UniqueConstraint('ref', name=op.f('uq_request_ref'))
    )
    op.create_index(op.f('ix_request_event_id'), 'request', ['event_id'], unique=False)
    op.create_index(op.f('ix_request_farmer_id'), 'request', ['farmer_id'], unique=False)
    op.create_index(op.f('ix_request_parent_request_id'), 'request', ['parent_request_id'], unique=False)
    op.create_index(op.f('ix_request_received_at'), 'request', ['received_at'], unique=False)
    op.create_index(op.f('ix_request_state'), 'request', ['state'], unique=False)
    op.create_table('booking',
    sa.Column('ref', sa.String(), server_default=sa.text("'BK-' || nextval('booking_ref_seq')"), nullable=False),
    sa.Column('request_id', sa.UUID(), nullable=True),
    sa.Column('farmer_id', sa.UUID(), nullable=False),
    sa.Column('field_id', sa.UUID(), nullable=True),
    sa.Column('service_id', sa.UUID(), nullable=False),
    sa.Column('village_id', sa.UUID(), nullable=True),
    sa.Column('group_id', sa.UUID(), nullable=True),
    sa.Column('acres', sa.Numeric(precision=8, scale=3), nullable=True),
    sa.Column('site_lat', sa.Float(), nullable=True),
    sa.Column('site_lng', sa.Float(), nullable=True),
    sa.Column('quote_snapshot', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
    sa.Column('preferred_from', sa.Date(), nullable=True),
    sa.Column('preferred_to', sa.Date(), nullable=True),
    sa.Column('job_window', postgresql.TSTZRANGE(), nullable=True),
    sa.Column('state', sa.Enum('waitlisted', 'confirmed', 'dispatched', 'in_progress', 'completed', 'verified', 'invoiced', 'closed', 'rescheduled', 'cancelled', 'interrupted', 'disputed', name='bookingstate', native_enum=False, length=32), nullable=False),
    sa.Column('queue_rank', sa.Float(), nullable=True),
    sa.Column('received_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('needs_attention', sa.Boolean(), nullable=False),
    sa.Column('attention_reason', sa.String(), nullable=True),
    sa.Column('cancel_reason', sa.String(), nullable=True),
    sa.Column('id', sa.UUID(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['farmer_id'], ['farmer.id'], name=op.f('fk_booking_farmer_id_farmer')),
    sa.ForeignKeyConstraint(['field_id'], ['field.id'], name=op.f('fk_booking_field_id_field')),
    sa.ForeignKeyConstraint(['group_id'], ['farmer_group.id'], name=op.f('fk_booking_group_id_farmer_group')),
    sa.ForeignKeyConstraint(['request_id'], ['request.id'], name=op.f('fk_booking_request_id_request')),
    sa.ForeignKeyConstraint(['service_id'], ['service.id'], name=op.f('fk_booking_service_id_service')),
    sa.ForeignKeyConstraint(['village_id'], ['village.id'], name=op.f('fk_booking_village_id_village')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_booking')),
    sa.UniqueConstraint('ref', name=op.f('uq_booking_ref')),
    sa.UniqueConstraint('request_id', name=op.f('uq_booking_request_id'))
    )
    op.create_index(op.f('ix_booking_farmer_id'), 'booking', ['farmer_id'], unique=False)
    op.create_index(op.f('ix_booking_service_id'), 'booking', ['service_id'], unique=False)
    op.create_index(op.f('ix_booking_state'), 'booking', ['state'], unique=False)
    op.create_table('callback_task',
    sa.Column('event_id', sa.UUID(), nullable=True),
    sa.Column('request_id', sa.UUID(), nullable=True),
    sa.Column('farmer_id', sa.UUID(), nullable=True),
    sa.Column('phone', sa.String(), nullable=False),
    sa.Column('reason', sa.Enum('missed_call', 'unclear_message', 'low_confidence', 'tool_overdue', 'outbox_failed', 'voice_dropped', name='callbackreason', native_enum=False, length=32), nullable=False),
    sa.Column('due_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('done_by', sa.UUID(), nullable=True),
    sa.Column('done_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('outcome', sa.String(), nullable=True),
    sa.Column('id', sa.UUID(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['done_by'], ['staff_user.id'], name=op.f('fk_callback_task_done_by_staff_user')),
    sa.ForeignKeyConstraint(['event_id'], ['inbound_event.id'], name=op.f('fk_callback_task_event_id_inbound_event')),
    sa.ForeignKeyConstraint(['farmer_id'], ['farmer.id'], name=op.f('fk_callback_task_farmer_id_farmer')),
    sa.ForeignKeyConstraint(['request_id'], ['request.id'], name=op.f('fk_callback_task_request_id_request')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_callback_task'))
    )
    op.create_table('job',
    sa.Column('booking_id', sa.UUID(), nullable=False),
    sa.Column('operator_id', sa.UUID(), nullable=True),
    sa.Column('primary_resource_id', sa.UUID(), nullable=True),
    sa.Column('state', sa.Enum('assigned', 'travelling', 'arrived', 'working', 'work_ended', 'verified', 'disputed', 'interrupted', 'cancelled', name='jobstate', native_enum=False, length=32), nullable=False),
    sa.Column('travel_started_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('arrived_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('started_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('ended_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('meter_start', sa.Numeric(precision=10, scale=1), nullable=True),
    sa.Column('meter_end', sa.Numeric(precision=10, scale=1), nullable=True),
    sa.Column('acres_done', sa.Numeric(precision=8, scale=3), nullable=True),
    sa.Column('end_gps', postgresql.JSONB(astext_type=sa.Text()), nullable=True),
    sa.Column('farmer_confirmed_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('confirm_method', sa.Enum('otp', 'tap_photo', 'refused', name='confirmmethod', native_enum=False, length=32), nullable=True),
    sa.Column('otp_hash', sa.String(), nullable=True),
    sa.Column('otp_expires_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('otp_attempts', sa.Integer(), nullable=False),
    sa.Column('id', sa.UUID(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint('meter_end IS NULL OR meter_start IS NULL OR meter_end > meter_start', name=op.f('ck_job_meter_increases')),
    sa.ForeignKeyConstraint(['booking_id'], ['booking.id'], name=op.f('fk_job_booking_id_booking')),
    sa.ForeignKeyConstraint(['operator_id'], ['resource.id'], name=op.f('fk_job_operator_id_resource')),
    sa.ForeignKeyConstraint(['primary_resource_id'], ['resource.id'], name=op.f('fk_job_primary_resource_id_resource')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_job')),
    sa.UniqueConstraint('booking_id', name=op.f('uq_job_booking_id'))
    )
    op.create_index(op.f('ix_job_operator_id'), 'job', ['operator_id'], unique=False)
    op.create_index(op.f('ix_job_primary_resource_id'), 'job', ['primary_resource_id'], unique=False)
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
    op.create_table('reservation',
    sa.Column('resource_id', sa.UUID(), nullable=False),
    sa.Column('booking_id', sa.UUID(), nullable=True),
    sa.Column('kind', sa.Enum('job', 'travel', 'leave', 'away', 'maintenance', name='reservationkind', native_enum=False, length=32), nullable=False),
    sa.Column('leg', sa.String(), nullable=True),
    sa.Column('slot', postgresql.TSTZRANGE(), nullable=False),
    sa.Column('status', sa.Enum('active', 'released', name='reservationstatus', native_enum=False, length=32), nullable=False),
    sa.Column('note', sa.String(), nullable=True),
    sa.Column('created_by', sa.UUID(), nullable=True),
    sa.Column('id', sa.UUID(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    postgresql.ExcludeConstraint((sa.column('resource_id'), '='), (sa.column('slot'), '&&'), where=sa.text("status <> 'released'"), using='gist', name='reservation_no_overlap'),
    sa.ForeignKeyConstraint(['booking_id'], ['booking.id'], name=op.f('fk_reservation_booking_id_booking')),
    sa.ForeignKeyConstraint(['created_by'], ['staff_user.id'], name=op.f('fk_reservation_created_by_staff_user')),
    sa.ForeignKeyConstraint(['resource_id'], ['resource.id'], name=op.f('fk_reservation_resource_id_resource')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_reservation'))
    )
    op.create_index(op.f('ix_reservation_booking_id'), 'reservation', ['booking_id'], unique=False)
    op.create_table('dispute',
    sa.Column('farmer_id', sa.UUID(), nullable=False),
    sa.Column('job_id', sa.UUID(), nullable=True),
    sa.Column('checkout_id', sa.UUID(), nullable=True),
    sa.Column('invoice_id', sa.UUID(), nullable=True),
    sa.Column('reason', sa.String(), nullable=False),
    sa.Column('state', sa.Enum('open', 'resolved', name='disputestate', native_enum=False, length=32), nullable=False),
    sa.Column('resolution', sa.String(), nullable=True),
    sa.Column('resolved_by', sa.UUID(), nullable=True),
    sa.Column('resolved_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('id', sa.UUID(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['checkout_id'], ['tool_checkout.id'], name=op.f('fk_dispute_checkout_id_tool_checkout')),
    sa.ForeignKeyConstraint(['farmer_id'], ['farmer.id'], name=op.f('fk_dispute_farmer_id_farmer')),
    sa.ForeignKeyConstraint(['invoice_id'], ['invoice.id'], name=op.f('fk_dispute_invoice_id_invoice')),
    sa.ForeignKeyConstraint(['job_id'], ['job.id'], name=op.f('fk_dispute_job_id_job')),
    sa.ForeignKeyConstraint(['resolved_by'], ['staff_user.id'], name=op.f('fk_dispute_resolved_by_staff_user')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_dispute'))
    )
    op.create_index(op.f('ix_dispute_farmer_id'), 'dispute', ['farmer_id'], unique=False)
    op.create_table('downtime',
    sa.Column('job_id', sa.UUID(), nullable=False),
    sa.Column('reason', sa.Enum('stuck', 'waiting_farmer', 'breakdown', 'weather', 'other', name='downtimereason', native_enum=False, length=32), nullable=False),
    sa.Column('minutes', sa.Integer(), nullable=False),
    sa.Column('billable', sa.Boolean(), nullable=False),
    sa.Column('approved_by', sa.UUID(), nullable=True),
    sa.Column('approved_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('note', sa.String(), nullable=True),
    sa.Column('client_key', sa.String(), nullable=True),
    sa.Column('id', sa.UUID(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint('minutes > 0', name=op.f('ck_downtime_positive')),
    sa.ForeignKeyConstraint(['approved_by'], ['staff_user.id'], name=op.f('fk_downtime_approved_by_staff_user')),
    sa.ForeignKeyConstraint(['job_id'], ['job.id'], name=op.f('fk_downtime_job_id_job')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_downtime')),
    sa.UniqueConstraint('client_key', name=op.f('uq_downtime_client_key'))
    )
    op.create_index(op.f('ix_downtime_job_id'), 'downtime', ['job_id'], unique=False)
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
    op.create_table('invoice_line',
    sa.Column('invoice_id', sa.UUID(), nullable=False),
    sa.Column('job_id', sa.UUID(), nullable=True),
    sa.Column('checkout_id', sa.UUID(), nullable=True),
    sa.Column('resource_id', sa.UUID(), nullable=True),
    sa.Column('kind', sa.Enum('service', 'tool_rent', 'late_days', 'damage', 'group_discount', 'adjustment', name='invoicelinekind', native_enum=False, length=32), nullable=False),
    sa.Column('description', sa.String(), nullable=False),
    sa.Column('qty', sa.Numeric(precision=10, scale=3), nullable=False),
    sa.Column('unit', sa.String(), nullable=False),
    sa.Column('rate_paise', sa.BigInteger(), nullable=False),
    sa.Column('amount_paise', sa.BigInteger(), nullable=False),
    sa.Column('evidence', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
    sa.Column('id', sa.UUID(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("job_id IS NOT NULL OR checkout_id IS NOT NULL OR kind = 'adjustment'", name=op.f('ck_invoice_line_verified_source')),
    sa.ForeignKeyConstraint(['checkout_id'], ['tool_checkout.id'], name=op.f('fk_invoice_line_checkout_id_tool_checkout')),
    sa.ForeignKeyConstraint(['invoice_id'], ['invoice.id'], name=op.f('fk_invoice_line_invoice_id_invoice')),
    sa.ForeignKeyConstraint(['job_id'], ['job.id'], name=op.f('fk_invoice_line_job_id_job')),
    sa.ForeignKeyConstraint(['resource_id'], ['resource.id'], name=op.f('fk_invoice_line_resource_id_resource')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_invoice_line'))
    )
    op.create_index(op.f('ix_invoice_line_invoice_id'), 'invoice_line', ['invoice_id'], unique=False)
    op.create_table('job_evidence',
    sa.Column('job_id', sa.UUID(), nullable=False),
    sa.Column('kind', sa.Enum('meter_start', 'meter_end', 'field', 'farmer', name='evidencekind', native_enum=False, length=32), nullable=False),
    sa.Column('media_key', sa.String(), nullable=True),
    sa.Column('ocr_value', sa.Numeric(precision=10, scale=1), nullable=True),
    sa.Column('value', sa.Numeric(precision=10, scale=3), nullable=True),
    sa.Column('gps', postgresql.JSONB(astext_type=sa.Text()), nullable=True),
    sa.Column('client_key', sa.String(), nullable=True),
    sa.Column('id', sa.UUID(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['job_id'], ['job.id'], name=op.f('fk_job_evidence_job_id_job')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_job_evidence')),
    sa.UniqueConstraint('client_key', name=op.f('uq_job_evidence_client_key'))
    )
    op.create_index(op.f('ix_job_evidence_job_id'), 'job_evidence', ['job_id'], unique=False)
    op.create_table('service_ticket',
    sa.Column('ref', sa.String(), server_default=sa.text("'TK-' || nextval('ticket_ref_seq')"), nullable=False),
    sa.Column('resource_id', sa.UUID(), nullable=False),
    sa.Column('job_id', sa.UUID(), nullable=True),
    sa.Column('kind', sa.Enum('preventive', 'breakdown', name='ticketkind', native_enum=False, length=32), nullable=False),
    sa.Column('state', sa.Enum('open', 'in_progress', 'waiting_parts', 'resolved', 'released', name='ticketstate', native_enum=False, length=32), nullable=False),
    sa.Column('reason', sa.String(), nullable=False),
    sa.Column('photo_key', sa.String(), nullable=True),
    sa.Column('location', postgresql.JSONB(astext_type=sa.Text()), nullable=True),
    sa.Column('labour_paise', sa.BigInteger(), nullable=False),
    sa.Column('notes', sa.String(), nullable=True),
    sa.Column('reported_by', sa.UUID(), nullable=True),
    sa.Column('opened_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('resolved_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('released_by', sa.UUID(), nullable=True),
    sa.Column('released_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('client_key', sa.String(), nullable=True),
    sa.Column('id', sa.UUID(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['job_id'], ['job.id'], name=op.f('fk_service_ticket_job_id_job')),
    sa.ForeignKeyConstraint(['released_by'], ['staff_user.id'], name=op.f('fk_service_ticket_released_by_staff_user')),
    sa.ForeignKeyConstraint(['reported_by'], ['staff_user.id'], name=op.f('fk_service_ticket_reported_by_staff_user')),
    sa.ForeignKeyConstraint(['resource_id'], ['resource.id'], name=op.f('fk_service_ticket_resource_id_resource')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_service_ticket')),
    sa.UniqueConstraint('client_key', name=op.f('uq_service_ticket_client_key')),
    sa.UniqueConstraint('ref', name=op.f('uq_service_ticket_ref'))
    )
    op.create_index(op.f('ix_service_ticket_resource_id'), 'service_ticket', ['resource_id'], unique=False)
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
    op.create_table('part_movement',
    sa.Column('part_id', sa.UUID(), nullable=False),
    sa.Column('ticket_id', sa.UUID(), nullable=True),
    sa.Column('qty', sa.Integer(), nullable=False),
    sa.Column('unit_cost_paise', sa.BigInteger(), nullable=False),
    sa.Column('note', sa.String(), nullable=True),
    sa.Column('actor_id', sa.UUID(), nullable=True),
    sa.Column('id', sa.UUID(), server_default=sa.text('gen_random_uuid()'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['actor_id'], ['staff_user.id'], name=op.f('fk_part_movement_actor_id_staff_user')),
    sa.ForeignKeyConstraint(['part_id'], ['part.id'], name=op.f('fk_part_movement_part_id_part')),
    sa.ForeignKeyConstraint(['ticket_id'], ['service_ticket.id'], name=op.f('fk_part_movement_ticket_id_service_ticket')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_part_movement'))
    )
    op.create_index(op.f('ix_part_movement_part_id'), 'part_movement', ['part_id'], unique=False)
    op.create_foreign_key('fk_farmer_group_leader_farmer_id_farmer', 'farmer_group', 'farmer', ['leader_farmer_id'], ['id'])
    op.create_foreign_key('fk_request_origin_job_id_job', 'request', 'job', ['origin_job_id'], ['id'])
    for q in POST:
        op.execute(q)


def downgrade() -> None:
    for q in DROP_PRE:
        op.execute(q)
    op.drop_constraint('fk_farmer_group_leader_farmer_id_farmer', 'farmer_group', type_='foreignkey')
    op.drop_constraint('fk_request_origin_job_id_job', 'request', type_='foreignkey')
    op.drop_index(op.f('ix_part_movement_part_id'), table_name='part_movement')
    op.drop_table('part_movement')
    op.drop_index(op.f('ix_fuel_allocation_job_id'), table_name='fuel_allocation')
    op.drop_index(op.f('ix_fuel_allocation_fuel_entry_id'), table_name='fuel_allocation')
    op.drop_table('fuel_allocation')
    op.drop_index(op.f('ix_service_ticket_resource_id'), table_name='service_ticket')
    op.drop_table('service_ticket')
    op.drop_index(op.f('ix_job_evidence_job_id'), table_name='job_evidence')
    op.drop_table('job_evidence')
    op.drop_index(op.f('ix_invoice_line_invoice_id'), table_name='invoice_line')
    op.drop_table('invoice_line')
    op.drop_index(op.f('ix_fuel_entry_resource_id'), table_name='fuel_entry')
    op.drop_table('fuel_entry')
    op.drop_index(op.f('ix_downtime_job_id'), table_name='downtime')
    op.drop_table('downtime')
    op.drop_index(op.f('ix_dispute_farmer_id'), table_name='dispute')
    op.drop_table('dispute')
    op.drop_index(op.f('ix_reservation_booking_id'), table_name='reservation')
    op.drop_table('reservation')
    op.drop_index(op.f('ix_queue_override_booking_id'), table_name='queue_override')
    op.drop_table('queue_override')
    op.drop_index(op.f('ix_job_primary_resource_id'), table_name='job')
    op.drop_index(op.f('ix_job_operator_id'), table_name='job')
    op.drop_table('job')
    op.drop_table('callback_task')
    op.drop_index(op.f('ix_booking_state'), table_name='booking')
    op.drop_index(op.f('ix_booking_service_id'), table_name='booking')
    op.drop_index(op.f('ix_booking_farmer_id'), table_name='booking')
    op.drop_table('booking')
    op.drop_index(op.f('ix_request_state'), table_name='request')
    op.drop_index(op.f('ix_request_received_at'), table_name='request')
    op.drop_index(op.f('ix_request_parent_request_id'), table_name='request')
    op.drop_index(op.f('ix_request_farmer_id'), table_name='request')
    op.drop_index(op.f('ix_request_event_id'), table_name='request')
    op.drop_table('request')
    op.drop_index(op.f('ix_payment_allocation_payment_id'), table_name='payment_allocation')
    op.drop_index(op.f('ix_payment_allocation_invoice_id'), table_name='payment_allocation')
    op.drop_table('payment_allocation')
    op.drop_table('weather_hold')
    op.drop_index('uq_tool_open_checkout', table_name='tool_checkout', postgresql_where=sa.text('in_at IS NULL'))
    op.drop_index(op.f('ix_tool_checkout_farmer_id'), table_name='tool_checkout')
    op.drop_table('tool_checkout')
    op.drop_index(op.f('ix_payment_farmer_id'), table_name='payment')
    op.drop_table('payment')
    op.drop_index('ix_outbox_pick', table_name='outbox_message')
    op.drop_index(op.f('ix_outbox_message_farmer_id'), table_name='outbox_message')
    op.drop_table('outbox_message')
    op.drop_index(op.f('ix_ledger_entry_farmer_id'), table_name='ledger_entry')
    op.drop_index(op.f('ix_ledger_entry_account'), table_name='ledger_entry')
    op.drop_table('ledger_entry')
    op.drop_index(op.f('ix_invoice_farmer_id'), table_name='invoice')
    op.drop_table('invoice')
    op.drop_index('uq_field_current', table_name='field', postgresql_where=sa.text('is_current'))
    op.drop_index(op.f('ix_field_farmer_id'), table_name='field')
    op.drop_table('field')
    op.drop_index(op.f('ix_expense_resource_id'), table_name='expense')
    op.drop_table('expense')
    op.drop_table('wage_rule')
    op.drop_index(op.f('ix_tariff_service_id'), table_name='tariff')
    op.drop_table('tariff')
    op.drop_table('subsidy_claim')
    op.drop_table('staff_user')
    op.drop_table('service_plan')
    op.drop_table('pay_period_line')
    op.drop_table('operator_auth')
    op.drop_index(op.f('ix_loan_emi_resource_id'), table_name='loan_emi')
    op.drop_table('loan_emi')
    op.drop_index(op.f('ix_farmer_village_id'), table_name='farmer')
    op.drop_table('farmer')
    op.drop_table('compatibility')
    op.drop_table('village')
    op.drop_table('setting')
    op.drop_table('service')
    op.drop_index(op.f('ix_resource_kind'), table_name='resource')
    op.drop_table('resource')
    op.drop_table('part')
    op.drop_index('ix_job_queue_pick', table_name='job_queue')
    op.drop_table('job_queue')
    op.drop_index(op.f('ix_inbound_event_received_at'), table_name='inbound_event')
    op.drop_index(op.f('ix_inbound_event_phone'), table_name='inbound_event')
    op.drop_table('inbound_event')
    op.drop_table('idempotency_key')
    op.drop_table('farmer_group')
    op.drop_table('district_land_unit')
    op.drop_index(op.f('ix_audit_event_entity_id'), table_name='audit_event')
    op.drop_index(op.f('ix_audit_event_entity'), table_name='audit_event')
    op.drop_table('audit_event')
    for q in DROP_POST:
        op.execute(q)
