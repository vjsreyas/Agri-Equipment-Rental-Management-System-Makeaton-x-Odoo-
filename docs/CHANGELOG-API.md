# API changelog

Rule: add, never rename/remove a published field. Breaking changes are logged here.

## 1.0.0 – Phase 1 (2026-12-19)
- Initial contract: all routes declared. Real: auth, users, settings, services, tariffs, district units, villages, templates, enums,
  media upload/url, farmers & fields, manual requests, slot suggestion, bookings, board, queue & override, surge, operators & leave, SSE.
- Everything else returns fixtures with `X-Mock: true`.

## 1.1.0 – Phase 2 (2026-12-19)
- Now real (no `X-Mock`): `GET /inbox`, `PATCH /requests/{id}`, `POST /requests/{id}/merge|reject|ask-farmer`, `GET|PATCH /callbacks`,
  `POST /intake/simulate-missed-call`, `POST /webhooks/whatsapp`, `POST /webhooks/missed-call`. Response shapes unchanged.
- `POST /webhooks/whatsapp` now documents its body inline (raw JSON, signed). The `WhatsAppWebhookIn` component is no longer referenced
  (the signature is verified on the raw bytes before parsing). Not used by the frontend.
- `RequestOut.media_key` is now filled for voice notes. New 401 `INVALID_SIGNATURE` on both webhooks.
- `ask-farmer` accepts `field` in: area_value, area_unit, village, service_code, preferred_from, crop; otherwise 422 with `details.allowed`.

## 1.2.0 – Phase 3 (2026-12-19)
- Every route is now real. `X-Mock` and `x-mock` are gone (CORS no longer exposes the header).
- New schemas only (additive): `JobQueueOut`, `SnapshotOut`. `GET /system/jobs` and `POST /system/jobs/{id}/retry` return `JobQueueOut`.
- `GET /p/bill/{token}/pdf` returns `application/pdf` (no JSON model).
- New 429 `RATE_LIMITED` on `POST /auth/login` and `/auth/operator-login` after 5 failures (`details.retry_after_s`), and on `POST /op/jobs/{id}/otp` and `/confirm` (OTP lock). `details` has no attempt counter.
- `POST /media/upload-url` returns 422 `VALIDATION_FAILED` for a disallowed type or size over the limit. Attaching a `media_key` re-checks the stored object.
- Intake: a sender over the voice-note limit still gets 200, the event is kept as `unhandled` and shows in `/inbox`.
- Weather holds: `affected[].outcome` becomes `notified` only after `POST /weather-holds/{id}/approve`.
- `weather_hold.affected` is stored; templates `weather_hold` and `owner_snapshot` added (Hindi).

## Database revision

- Removed `GET /fuel` and `POST /op/fuel`, fuel drafts from `POST /op/sync`, and the `fuel` field from job cards. Clients should remove retired fuel drafts from their offline queues before syncing.
- Removed the fuel receipt media purpose and diesel fields from fleet analytics. Fleet CSV no longer includes the `diesel_paise` column. Running cost is calculated from wages, maintenance, and approved expenses.
- Queue overrides retain their API response and badge fields. Field and request acreage and invoice totals retain their API fields.

## 1.3.0 – WhatsApp automation (2026-12-20)
- New: `GET /chats` (threads, latest first), `GET /chats/{phone}` (messages both directions; voice notes carry `transcript` and `media_url`).
- New: `POST /p/bill/{token}/cash` (public, farmer chooses cash to the operator; emits `payment.cash_promised`, sends a Hindi note).
- Extraction schema (internal, LLM output) is now `notes, service, area_value, area_unit, preferred_from, preferred_to`. Farmer, village
  and field come from the registered number. `RequestOut.crop`/`group_size` stay in the contract but are null for WhatsApp requests.
- Complete WhatsApp requests are booked automatically; `RequestOut.state` may already be `converted` when staff first see it.
- New template keys: `onboard_details`, `slot_options`, `invalid_choice`, `cash_noted`.

## 1.4.0 – Seasonal diesel tracking (2026-12-20)
- New: `expense.litres` (`ExpenseIn.litres`, `ExpenseOut.litres`). A diesel fill is an expense with `category: "diesel"`, a machine and litres.
- New: `CostBreakdown.diesel_paise` and `CostBreakdown.diesel_litres`; diesel is now part of `running_cost_paise` and no longer in `other_paise`.
- `fleet.csv` has a `diesel_paise` column after `maintenance_paise`.

## Feedback
- New: `GET/POST /feedback`, `PATCH /feedback/{id}`, `POST /feedback/request`, `GET /feedback/insights`; settings `feedback_delay_minutes`; templates `feedback_request`, `feedback_thanks`.

## Sessions, inbox and daily billing (2026-12-20)

- New authenticated routes: `POST /auth/logout`, `POST /auth/logout-all`, `POST /auth/change-password` (operators change their PIN), and `POST /auth/stream-ticket`.
- `MeOut.must_change_password` indicates when the account must change its password. `RefreshIn.refresh_token` is optional in cookie mode.
- SSE clients using a query parameter must now pass a short-lived `ticket` from `/auth/stream-ticket`. Bearer header authentication remains available.
- `GET /inbox` accepts search `q` and `order=newest|oldest` (default `newest`).
- `GET /inbox?include_activity=true` includes converted requests and standalone WhatsApp activity (`kind: "message"`).
- `GET /chats/{phone}` returns a `next_cursor` for older messages. Each page retains its oldest-first order. `ChatMessage.request_id` links an inbound message to its request when one exists.
- Confirmed WhatsApp bookings include a signed booking link. `GET /p/booking/{token}` returns the service, village, scheduled time, status and estimated price.
- `GET /invoices` returns invoice numbers in descending numeric order.
- `PublicBillOut.invoices` provides per-invoice totals, balances and UPI payloads. `PublicBillLine.invoice_number` identifies the invoice that owns each line.
