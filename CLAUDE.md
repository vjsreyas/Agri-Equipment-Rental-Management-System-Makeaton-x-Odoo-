# Dharti Agri Rentals – backend rules (read before every task)

Spec: docs/PRD.md. Re-read only the section IDs you work on. Backend only; the frontend team consumes our API.

## Stack (PRD §9)
- FastAPI + Pydantic v2 + SQLAlchemy 2 (async, asyncpg) + Alembic + pytest/httpx. Python 3.12.
- Postgres 16 + btree_gist. Worker = same image (`python -m app.worker`): Postgres `job_queue` with FOR UPDATE SKIP LOCKED + APScheduler. MinIO for media.
- docker-compose: db, minio, api, worker, ngrok (dev profile), commented `web` slot.
- Layout: `backend/app/<module>/{models,schemas,service,router}.py`. Routers thin, rules in services.

## Data rules
- Money = integer paise (`*_paise`). Times stored UTC (timestamptz), returned ISO 8601 with offset.
- Areas = numeric acres. Bigha/hectare -> acres ONLY via `district_land_unit`. Never by the LLM.
- `ledger_entry` and `audit_event` are insert-only (trigger + no UPDATE/DELETE grant for app role).
  Queue overrides are recorded in `audit_event`. Balances come from views. Corrections = reversal entries with actor + reason.
- Field edits create a new version row; past job quantities never change.

## Capacity
- Every booking/reschedule/reassign/promotion goes through ONE function: `scheduling.service.confirm_booking`.
  It inserts all reservation rows in one transaction (savepoint per attempt).
- Overlap is prevented by `EXCLUDE USING gist (resource_id WITH =, slot WITH &&) WHERE status <> 'released'`.
- Seed drill / rotavator / straw reaper reserve tractor + implement + operator together. Leave, away and
  maintenance are rows in the same reservation table.
- State changes only via the transition tables in `app/core/state.py`; each move writes an audit event.

## Messaging & webhooks
- Never call WhatsApp directly: write `outbox_message` in the same transaction; the worker sends it.
- Farmer-facing text = fixed Hindi templates in `app/notify/templates.py`. Never LLM text to farmers.
- Webhooks: verify signature, insert `inbound_event` (unique provider_msg_id), enqueue job, return 200. Work happens in the worker.

## AI
- Adapters `SpeechToText`, `Extractor`, `MeterReader` with deterministic fakes; `AI_MODE=fake|live`.
- LLM returns schema-validated JSON only. It never reserves, prices or converts units.

## API contract (public – the frontend generates types from it)
- All routes under `/api/v1`. Explicit Pydantic request/response models, every field has a description, every model has `examples`.
- No untyped dicts in responses. Errors: `{code, message, details}` with stable codes (see `app/core/errors.py`).
- 409 SLOT_CONFLICT returns `details.next_slots`.
- Lists: cursor pagination `{items, next_cursor}`, filters as query params, snake_case JSON.
- Every retryable write accepts `Idempotency-Key`.
- Not-yet-built routes return fixture examples with header `X-Mock: true` and `x-mock: true` in OpenAPI.
- `make openapi` regenerates docs/openapi.json. Add, never rename. Breaking changes -> docs/CHANGELOG-API.md.
- SSE event types are documented in docs/EVENTS.md; keep it in sync.

## Scope
- Build P0 + P1 only. P2 (voice agent, real missed-call provider, maps API, rainfall feed) = stub behind a flag.
- No features outside the PRD. Edit over rewrite. No speculative abstractions. Fix causes, not tests.
- Ambiguity: pick the simplest option consistent with these rules and log it under Deviations in docs/INTEGRATION.md.

## Workflow
- Tests required for every acceptance test ID touched (`make test`, runs in compose against `dharti_test`).
- Do NOT git commit or push; the team commits. Frontend work lives on a separate branch.
