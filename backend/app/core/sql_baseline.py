"""Raw SQL for the baseline: extension, sequences, views, insert-only triggers, invariants, grants."""

PRE = [
    "CREATE EXTENSION IF NOT EXISTS btree_gist",
    "CREATE SEQUENCE request_ref_seq START 1001",
    "CREATE SEQUENCE booking_ref_seq START 5001",
    "CREATE SEQUENCE invoice_no_seq START 1",
    "CREATE SEQUENCE ticket_ref_seq START 101",
]

POST = [
    # ---- insert-only tables ----
    """CREATE FUNCTION forbid_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION '% is insert-only; write a reversal/new row instead', TG_TABLE_NAME
  USING ERRCODE = 'insufficient_privilege'; END $$""",
    *[f"CREATE TRIGGER {t}_insert_only BEFORE UPDATE OR DELETE ON {t} FOR EACH ROW EXECUTE FUNCTION forbid_mutation()"
      for t in ("ledger_entry", "audit_event", "queue_override")],
    # ---- fuel allocations sum to the fill total ----
    """CREATE FUNCTION check_fuel_allocation() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE s bigint; t bigint;
BEGIN
  SELECT COALESCE(SUM(amount_paise), 0) INTO s FROM fuel_allocation WHERE fuel_entry_id = NEW.fuel_entry_id;
  SELECT total_paise INTO t FROM fuel_entry WHERE id = NEW.fuel_entry_id;
  IF s <> t THEN RAISE EXCEPTION 'fuel allocations (%) must sum to the fill total (%)', s, t USING ERRCODE = 'check_violation'; END IF;
  RETURN NULL;
END $$""",
    """CREATE CONSTRAINT TRIGGER fuel_allocation_sum AFTER INSERT OR UPDATE ON fuel_allocation
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_fuel_allocation()""",
    # ---- payment allocations never exceed the payment ----
    """CREATE FUNCTION check_payment_allocation() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE s bigint; p bigint;
BEGIN
  SELECT COALESCE(SUM(amount_paise), 0) INTO s FROM payment_allocation WHERE payment_id = NEW.payment_id;
  SELECT amount_paise INTO p FROM payment WHERE id = NEW.payment_id;
  IF s > p THEN RAISE EXCEPTION 'allocations (%) exceed payment (%)', s, p USING ERRCODE = 'check_violation'; END IF;
  RETURN NULL;
END $$""",
    """CREATE CONSTRAINT TRIGGER payment_allocation_sum AFTER INSERT OR UPDATE ON payment_allocation
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_payment_allocation()""",
    # ---- views ----
    """CREATE VIEW v_farmer_balance AS
SELECT f.id AS farmer_id, f.village_id, COALESCE(SUM(l.amount_paise), 0)::bigint AS balance_paise
FROM farmer f LEFT JOIN ledger_entry l ON l.farmer_id = f.id AND l.account = 'farmer_receivable'
GROUP BY f.id, f.village_id""",
    """CREATE VIEW v_deposit_balance AS
SELECT f.id AS farmer_id, COALESCE(-SUM(l.amount_paise), 0)::bigint AS held_paise
FROM farmer f LEFT JOIN ledger_entry l ON l.farmer_id = f.id AND l.account = 'deposit'
GROUP BY f.id""",
    """CREATE VIEW v_dues_by_village AS
SELECT v.id AS village_id, v.name,
  COUNT(b.farmer_id) FILTER (WHERE b.balance_paise > 0) AS farmers_with_dues,
  COALESCE(SUM(b.balance_paise) FILTER (WHERE b.balance_paise > 0), 0)::bigint AS outstanding_paise
FROM village v LEFT JOIN v_farmer_balance b ON b.village_id = v.id
GROUP BY v.id, v.name""",
    """CREATE VIEW v_part_stock AS
SELECT p.id AS part_id, COALESCE(SUM(m.qty), 0)::bigint AS qty
FROM part p LEFT JOIN part_movement m ON m.part_id = p.id GROUP BY p.id""",
    """CREATE VIEW v_machine_economics AS
WITH rev AS (
  SELECT il.resource_id, date_trunc('month', i.issued_at AT TIME ZONE 'Asia/Kolkata')::date AS month, SUM(il.amount_paise) AS v
  FROM invoice_line il JOIN invoice i ON i.id = il.invoice_id
  WHERE i.state = 'posted' AND il.resource_id IS NOT NULL GROUP BY 1, 2),
fuel AS (
  SELECT resource_id, date_trunc('month', filled_at AT TIME ZONE 'Asia/Kolkata')::date AS month, SUM(total_paise) AS v
  FROM fuel_entry GROUP BY 1, 2),
wages AS (
  SELECT j.primary_resource_id AS resource_id, date_trunc('month', j.started_at AT TIME ZONE 'Asia/Kolkata')::date AS month,
    SUM(ROUND(EXTRACT(EPOCH FROM (j.ended_at - j.started_at)) / 3600.0 * w.per_hour_paise))::bigint AS v
  FROM job j JOIN wage_rule w ON w.operator_id = j.operator_id
  WHERE j.started_at IS NOT NULL AND j.ended_at IS NOT NULL AND j.primary_resource_id IS NOT NULL GROUP BY 1, 2),
maint AS (
  SELECT t.resource_id, date_trunc('month', t.opened_at AT TIME ZONE 'Asia/Kolkata')::date AS month,
    SUM(t.labour_paise + COALESCE((SELECT SUM(-pm.qty * pm.unit_cost_paise) FROM part_movement pm
                                   WHERE pm.ticket_id = t.id AND pm.qty < 0), 0))::bigint AS v
  FROM service_ticket t GROUP BY 1, 2),
other AS (
  SELECT resource_id, date_trunc('month', spent_on)::date AS month, SUM(amount_paise) AS v
  FROM expense WHERE resource_id IS NOT NULL AND approved_by IS NOT NULL GROUP BY 1, 2),
k AS (SELECT resource_id, month FROM rev UNION SELECT resource_id, month FROM fuel UNION SELECT resource_id, month FROM wages
      UNION SELECT resource_id, month FROM maint UNION SELECT resource_id, month FROM other)
SELECT k.resource_id, k.month,
  COALESCE(rev.v, 0)::bigint AS revenue_paise,
  COALESCE(fuel.v, 0)::bigint AS diesel_paise,
  COALESCE(wages.v, 0)::bigint AS wages_paise,
  COALESCE(maint.v, 0)::bigint AS maintenance_paise,
  COALESCE(other.v, 0)::bigint AS other_paise,
  (COALESCE(fuel.v, 0) + COALESCE(wages.v, 0) + COALESCE(maint.v, 0) + COALESCE(other.v, 0))::bigint AS running_cost_paise,
  (COALESCE(rev.v, 0) - COALESCE(fuel.v, 0) - COALESCE(wages.v, 0) - COALESCE(maint.v, 0) - COALESCE(other.v, 0))::bigint AS contribution_paise
FROM k
LEFT JOIN rev ON rev.resource_id = k.resource_id AND rev.month = k.month
LEFT JOIN fuel ON fuel.resource_id = k.resource_id AND fuel.month = k.month
LEFT JOIN wages ON wages.resource_id = k.resource_id AND wages.month = k.month
LEFT JOIN maint ON maint.resource_id = k.resource_id AND maint.month = k.month
LEFT JOIN other ON other.resource_id = k.resource_id AND other.month = k.month""",
    """CREATE VIEW v_utilisation AS
WITH worked AS (
  SELECT x.resource_id, (j.started_at AT TIME ZONE 'Asia/Kolkata')::date AS day,
    SUM(EXTRACT(EPOCH FROM (j.ended_at - j.started_at)) / 3600.0) AS hours
  FROM job j CROSS JOIN LATERAL (VALUES (j.primary_resource_id), (j.operator_id)) AS x(resource_id)
  WHERE j.started_at IS NOT NULL AND j.ended_at IS NOT NULL AND x.resource_id IS NOT NULL GROUP BY 1, 2),
blocked AS (
  SELECT resource_id, (lower(slot) AT TIME ZONE 'Asia/Kolkata')::date AS day,
    SUM(EXTRACT(EPOCH FROM (upper(slot) - lower(slot))) / 3600.0) AS hours
  FROM reservation WHERE status = 'active' AND kind IN ('maintenance', 'leave', 'away') GROUP BY 1, 2)
SELECT COALESCE(w.resource_id, b.resource_id) AS resource_id, COALESCE(w.day, b.day) AS day,
  COALESCE(w.hours, 0)::numeric(8, 2) AS worked_hours, COALESCE(b.hours, 0)::numeric(8, 2) AS blocked_hours
FROM worked w FULL OUTER JOIN blocked b ON b.resource_id = w.resource_id AND b.day = w.day""",
    # ---- runtime role: no UPDATE/DELETE on insert-only tables ----
    """DO $$ BEGIN
IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dharti_app') THEN
  GRANT USAGE ON SCHEMA public TO dharti_app;
  GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO dharti_app;
  GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO dharti_app;
  REVOKE UPDATE, DELETE, TRUNCATE ON ledger_entry, audit_event, queue_override FROM dharti_app;
END IF; END $$""",
]

DROP_PRE = [f"DROP VIEW IF EXISTS {v}" for v in
            ("v_utilisation", "v_machine_economics", "v_part_stock", "v_dues_by_village", "v_deposit_balance", "v_farmer_balance")]
DROP_POST = [
    "DROP FUNCTION IF EXISTS forbid_mutation, check_fuel_allocation, check_payment_allocation CASCADE",
    "DROP SEQUENCE IF EXISTS request_ref_seq, booking_ref_seq, invoice_no_seq, ticket_ref_seq",
]
