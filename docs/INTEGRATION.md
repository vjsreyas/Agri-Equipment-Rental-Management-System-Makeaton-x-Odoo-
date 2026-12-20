# Dharti API – integration guide (frontend)

- **Base URL:** `http://localhost:8000/api/v1` · Swagger UI `http://localhost:8000/docs` · contract file `docs/openapi.json` (regenerate: `make openapi`).
- **Run:** `cp .env.example .env && make up && make seed` (`make seed SCENARIO=rain` adds 3 hired-in seed drills for the AT-06 demo).
- **Types:** generate TS from `docs/openapi.json` (e.g. `npx openapi-typescript docs/openapi.json -o src/api.d.ts`). All enums: `GET /meta/enums`.

## Demo logins
| Role | Login | Secret | Endpoint |
|---|---|---|---|
| owner | owner@dharti.local | owner123 | POST /auth/login |
| manager | manager@dharti.local | manager123 | POST /auth/login |
| mechanic | mechanic@dharti.local | mechanic123 | POST /auth/login |
| operator (OP-01…OP-10) | +919000000101 … +919000000110 | PIN 1234 | POST /auth/operator-login |

## Auth flow
`POST /auth/login` → `{access_token (15 min), refresh_token (7 d), user}`. Send `Authorization: Bearer <access>`.
On 401 call `POST /auth/refresh {refresh_token}`. `GET /me` returns `role` + `permissions[]` – gate screens on permissions; the API enforces them anyway (403 FORBIDDEN).

## Conventions
- JSON snake_case. Money = integer **paise** (`*_paise`; ₹12,700 = 1270000). Areas = acres (decimal strings). Times = ISO 8601 UTC (`…Z`); render in IST.
- **Errors** (every non-2xx): `{code, message, details}`. Codes: `VALIDATION_FAILED` (details.fields), `UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`,
  `SLOT_CONFLICT` (409, details.next_slots = 3 options → "This slot was just taken – here are the next 3"), `INVALID_TRANSITION` (details.current_state/allowed),
  `REASON_REQUIRED` (422, details.required), `CONFLICT`, `ALREADY_BOOKED`, `IDEMPOTENCY_CONFLICT`, `IDEMPOTENCY_IN_PROGRESS`, `RATE_LIMITED`,
  `INVALID_SIGNATURE`, `FEATURE_DISABLED`, `UNKNOWN_UNIT`, `NO_TARIFF`, `INTERNAL`.
- **Pagination:** lists return `{items, next_cursor}`; pass `?cursor=<next_cursor>&limit=50`. `next_cursor=null` = last page.
- **Idempotency:** send `Idempotency-Key: <uuid>` on every POST/PUT/PATCH you may retry (offline sync, payments). Replays return the first response with header `Idempotent-Replayed: true`.
- **Mocks:** routes not built yet return realistic fixture data with response header `X-Mock: true` (and `x-mock: true` in OpenAPI). Shapes are final.

## Live updates (SSE)
For browser EventSource, call authenticated `POST /auth/stream-ticket` and open `GET /stream?channels=inbox&channels=board&ticket=<ticket>`.
Get a fresh ticket on reconnect. Tickets expire after 60 seconds.
Each message: `event: <channel>` and `data: {channel, type, entity, id, data}`. Event types: docs/EVENTS.md. Treat events as "refetch this entity".

## Uploads
1. `POST /media/upload-url {purpose, content_type}` → `{upload_url, media_key, headers}`.
2. `PUT upload_url` with the raw bytes and the returned headers (direct to MinIO, ~200 KB photos).
3. Send `media_key` in the related call (job event, checkout…). To display: `GET /media/url?key=…`.

## Booking flow (slot picker)
`POST /requests/{id}/slots` → 3 options (exact tractor/implement/operator, travel, price) → `POST /bookings {request_id, slot:{start, resource_ids}}`.
409 SLOT_CONFLICT → show `details.next_slots`. Use `on_conflict:"waitlist"` to join the fair queue instead.
Board drag = `PATCH /bookings/{id} {to_state:"rescheduled", slot, reason, farmer_agreement}` (server re-validates).

## Screen → endpoints (PRD §8)
| Screen | Endpoints |
|---|---|
| Login | POST /auth/login, /auth/operator-login, /auth/refresh, GET /me |
| Today (home) | GET /today, SSE inbox/board/jobs/tools/fleet |
| Inbox | GET /inbox, GET/PATCH /requests/{id}, POST /requests (walk-in/group), /requests/{id}/merge, /reject, /ask-farmer, GET/PATCH /callbacks, POST /intake/simulate-missed-call, GET /media/url, GET /farmers?phone= |
| Slot picker | POST /requests/{id}/slots, POST /bookings |
| Resource board | GET /board?from&to&kinds, PATCH /bookings/{id}, GET /bookings/{id}, POST /operators/{id}/leave, GET /operators, GET /resources |
| Queue | GET /queue?service, POST /queue/override, PUT /settings/surge, POST /weather-holds, /weather-holds/{id}/approve |
| Farmers | GET/POST /farmers, GET/PATCH /farmers/{id}, POST /farmers/{id}/fields, PATCH /fields/{id}, GET /villages |
| Jobs | GET /jobs, GET /jobs/{id}, PATCH /downtime/{id}, GET/PATCH /disputes |
| Tools | GET /tools, GET /tools/summary, POST /tools/{id}/checkout, /checkin |
| Fleet & maintenance | GET /fleet, GET/POST /tickets, PATCH /tickets/{id}, POST /tickets/{id}/release, /notify-farmers, GET/POST /parts, POST /parts/{id}/movements, GET /reports/pre-season |
| Khata | GET /khata, POST /payments, GET /payments, GET /farmers/{id}/statement, GET /invoices, GET /invoices/{id}, POST /jobs/{id}/invoice, GET /reminders, POST /ledger/reversal, /ledger/write-off, /invoices/{id}/void, GET /ledger |
| Owner analytics | GET /analytics/{today,fleet,collections,season}?range&from&to&village_id&machine_id, GET /exports/{view}.csv, POST /share, GET /payroll, GET/POST/PATCH /loans, /subsidy-claims, /expenses |
| Settings | GET/PATCH /settings, GET/POST /tariffs, GET/PATCH /services, GET/PUT /district-units, GET/POST/PATCH /users, GET /templates, GET /integrations/status |
| Operator PWA | POST /auth/operator-login, GET /op/jobs, POST /op/jobs/{id}/events, /otp, /confirm, POST /op/sync, /op/breakdown, POST /media/upload-url |
| Public pages | GET /p/bill/{token}, GET /p/queue/{token} |

## Deviations (logged per working rules)
- **MinIO image:** `minio/minio` is no longer pullable from Docker Hub; compose uses `cgr.dev/chainguard/minio`. The bucket is created by the api on start (`app.core.init_bucket`) instead of an `mc` container.
- **AT-06 vs fleet:** the brief has 5 seed drills, so at most 5 seed-drill jobs fit one slot. The test uses its own 8+8+10 fixture; `make seed SCENARIO=rain` adds 3 hired-in drills for the live demo.
- **Travel buffers:** outbound leg = previous job's site (same IST day) or depot → field; return leg = field → depot. The return leg is "soft": a job chained right after it replaces it. If that chained booking is cancelled or rescheduled, the earlier job's return leg is restored (Phase 3).
- **Additive tables/columns** needed by §8 screens: `dispute`, `expense`, `weather_hold`; `staff_user.resource_id`, `field.lineage_id/is_current`, `booking.site_lat/lng/needs_attention`, `reservation.leg`, `request.ref/dedupe_key/origin_job_id`, `invoice_line.resource_id`, `part.per_service_qty`, `ledger_entry.entry_group/reverses_id`; ledger account `writeoff`.
- **Additive routes** (screens needed them): `/me`, `/users`, `/services`, `/tariffs`, `/district-units`, `/villages`, `/templates`, `/meta/enums`, `/resources`, `/operators`, `/operators/{id}/leave`, `/bookings` (list/detail), `/today`, `/jobs`, `/downtime/{id}`, `/disputes`, `/tools/summary`, `/tickets/{id}/notify-farmers`, `/parts/{id}/movements`, `/invoices` (list, void), `/payments` (list), `/ledger`, `/ledger/write-off`, `/reminders`, `/farmers/{id}/statement`, `/payroll`, `/loans`, `/subsidy-claims`, `/expenses`, `/weather-holds`, `/integrations/status`, `/media/url`, `/intake/simulate-missed-call`.
- **"Pay after mandi"** is modelled as invoice `payment_terms=after_mandi` + `due_on`, not as a payment method (it is not cash).
- **Times** are returned in UTC (`Z`), as agreed. Group rate = `farmer_group.agreed_rate_rules.discount_pct`.
- **SCH-06 weather holds** (P1) are implemented in Phase 3: interrupt, propose, notify only after approval.

## Phase 2 deviations
- **Webhook secret:** `POST /webhooks/whatsapp` returns 401 when `WHATSAPP_APP_SECRET` is empty (cannot verify = reject). `.env.example` ships `dev-whatsapp-secret`.
- **Fake mode never messages anyone:** with `AI_MODE=fake` the WhatsApp sender is also fake (logged only), so a dev stack cannot text real farmers. Live needs `AI_MODE=live` + WhatsApp token/phone id.
- **ffmpeg** (OGG/Opus to WAV) runs only in live mode; fake STT reads the bytes as text. Image now includes ffmpeg (`make build`).
- **Missing farmer:** an inbound message from an unknown phone creates a farmer (name from the model or the phone) because every request needs `farmer_id`. Matched farmers are never edited. The farmer's saved fields are suggested only.
- **AI drafts are `ready` only if** nothing is missing, nothing failed validation and every confidence is >= `CONFIDENCE_THRESHOLD` (0.75); else `needs_review`. Staff edits set that field's confidence to 1.0.
- **Callback due time:** missed call / unclear message = 1 h after receipt. A failed outbox message (5 tries) raises a callback `outbox_failed`; the error text is stored in `callback_task.outcome` (no notes column).
- **Outbox backoff:** 10 s, 20 s, 40 s, 80 s, then failed (max 5 attempts). Poll every 2 s.
- **Unhandled in inbox:** events with status `unhandled` (non text/audio WhatsApp types) or `failed` (job exhausted retries). Events still `received` are in flight and not listed.
- **STT/LLM live adapters** (Sarvam, Whisper, Gemini, Anthropic, OpenAI, WhatsApp Cloud) are written against the public REST APIs but not exercised without keys. Run `make stt-bench` with real clips in `./bench/` before choosing `STT_PROVIDER`.

## Phase 3 deviations
- **No attempt counter in error `details`:** the shared error model has fixed keys, so a wrong OTP is a plain 422 and the 5th wrong try is 429 with `retry_after_s`.
- **OTP:** 4 digits, hashed, valid `OTP_TTL`, one send per 30 s, lock 15 min after 5 wrong tries. A lock voids the current code, a new one is needed after it expires.
- **Upload size:** a presigned PUT cannot cap size, so the object is re-checked (stat) when its key is attached and deleted if too large or the wrong type.
- **Unapproved downtime is billable** until a manager approves it as non-billable.
- **Utilisation** = working hours / shift hours available in the range; the denominator text is returned with every figure.
- **Earned vs collected** are never mixed: earned = invoices posted, collected = payments, deposits are held separately and never revenue.
- **Damage not agreed:** the deposit stays held and a dispute opens; refund is posted when the dispute is resolved with an amount.
- **Failed jobs** stay in `job_queue` with `state=failed` after 5 attempts and are visible/retryable by the owner at `/system/jobs`.
- **PDF bill** uses WeasyPrint with Noto/Lohit Devanagari fonts installed in the image (`make build` after pulling).
- **Dues reminders:** on the due date, then every 7 days while the balance is positive.
- **WhatsApp first contact:** a number with no village and no earlier request is asked once for the tool/machine to rent, location (village), field and name in a single message (text or voice). The model extracts them, the farmer name and village (matched by name) are saved, the field and unmatched location go into the request notes. No menus. State lives in `wa_conversation` (migration 0006).
- **Simplified extraction:** the LLM returns English `notes` plus the machine, area and date. Village/field come from the farmer profile; with no spoken area and exactly one saved field, that field is used.
- **Automatic booking:** a complete WhatsApp request goes straight to `create_booking` (same `confirm_booking`, same EXCLUDE constraint). If the day is full the farmer gets up to 3 numbered slots; replying a number books it, `0` raises a callback. A slot taken meanwhile yields fresh options, so two farmers can never share a machine. No next slot at all = waitlist. Calls and walk-ins stay manual.
- **Bill link:** invoicing a job now queues `completed_bill` with the signed bill link (UPI QR on the page, or "pay cash to operator"). Staff record the cash with `POST /payments` when the operator hands it in.
