# Build state

## Phase 1 (done, committed): foundation
Schema, auth, settings, farmers/fields, manual requests, scheduling (confirm_booking, board, queue, surge, leave), SSE, idempotency, insert-only tables, AT-06..AT-10.

## Phase 2 (done, NOT committed): intake, AI, messaging, worker
- **Adapters** `app/ai/`: `SpeechToText` (fake, whisper, gemini), `Extractor` (fake, anthropic, openai), `WhatsApp` (fake, cloud). `AI_MODE=fake|live`. LLM output is validated by `parse_extraction` (strict schema, extra keys rejected); invalid output or unknown service gives a `needs_review` request with nothing guessed.
- **Webhooks** (`intake/router.py`): WhatsApp verifies `X-Hub-Signature-256` on the raw body; missed-call verifies `X-Webhook-Secret`. Both insert `inbound_event` (unique source + provider id), enqueue `process_inbound`, return 200. Bad signature = 401, nothing stored.
- **Worker** (`app/worker`): `job_queue` with FOR UPDATE SKIP LOCKED, retry with backoff, final-failure hook marks the event failed. APScheduler runs `send_outbox` every 2 s (`notify/sender.py`, 5 attempts, then `outbox_failed` callback).
- **process_inbound** (`intake/service.py`): download media, store in MinIO (`voice_note/YYYY/MM/DD/<event>.ogg`), ffmpeg (live only), STT, extract, validate, match farmer by phone, draft request (acres via `district_land_unit`), queue fixed Hindi ack. Missed call = callback task + Hindi "we'll call back", never a booking.
- **Now real (X-Mock removed):** inbox, request patch/merge/reject/ask-farmer, callbacks list/patch, simulate-missed-call, both webhooks. Farmers routes were already real.
- **Still mocked:** weather-holds, op/*, jobs, tools, maintenance, billing, analytics, share/public pages, integrations/status (phases 3+).
- **Tooling:** `make stt-bench` (reads `./bench/`, mounted at `/bench`), ffmpeg added to the image (rebuild: `make build`), new env vars in `.env.example` (GEMINI_API_KEY, LLM_MODEL, CONFIDENCE_THRESHOLD; WHATSAPP_APP_SECRET now has a dev value).
- **Tests:** `backend/tests/test_intake.py`: AT-01, 02, 03, 04, 05, 26, 27 (3 variants), outbox retry, inbox order. Full suite: 24 passed.
- **Docs updated:** EVENTS.md, CHANGELOG-API.md (1.1.0), INTEGRATION.md (Phase 2 deviations), openapi.json regenerated.
- **Known gaps:** live adapters untested (no keys); `make lint` has 6 pre-existing warnings in other files (db.py, jobs/schemas.py, seed.py); `request.group_size` is stored but not used for pricing.

## Phase 3 (done, NOT committed): field ops, money, analytics, security
- **Field ops** (`jobs/service.py`): operator events (travel, arrive, meter start/end with OCR value, work, area, downtime, end), farmer OTP (hashed, 4 digits, 5 wrong tries locks 15 min, one send per 30 s), tap+photo and refusal confirm, disputes, downtime approval, fuel with unusual-consumption flag and exact-to-the-paisa allocation by hours, `/op/sync` offline drafts (idempotent by client_key), `/op/breakdown`.
- **Money** (`billing/`): insert-only ledger, invoices from verified jobs (meter hours minus approved non-billable downtime), void/reverse/write-off (owner), payments allocated oldest first (advance kept), ageing, khata, statement, loans/EMI, subsidy workflow (never assumed approved), payroll with overtime, signed Hindi public bill + WeasyPrint PDF.
- **Tools** (`tools/`): checkout/checkin, rent + late-day + damage lines, deposit settled against agreed damage only, damage dispute, daily overdue scan (one reminder, one callback).
- **Maintenance** (`maintenance/`): service bands, fleet cards, tickets, breakdown flow (affected bookings + alternatives, staff-approved farmer notice), parts stock, pre-season report. Overdue-service policy `warn|block` in settings.
- **Scheduling:** weather hold (SCH-06) interrupts, proposes, notifies only after approval; return legs are restored when a chained job is cancelled or rescheduled.
- **Analytics** (`analytics/`): today, fleet (revenue, diesel, wages, maintenance, other, EMI, utilisation with its denominator), collections (earned vs collected), season, CSV, signed snapshot share, public bill/queue, SSE.
- **Security:** staff and operator login lockout (5 fails, 15 min, 429 RATE_LIMITED), OTP lock, voice-note throttle (5 per 10 min per sender, held as unhandled), upload type/size checks at url time and again on attach (`core/media.py`), job retry cap 5 then visible `failed` state (`/system/jobs`, retry), `/integrations/status` from real call records.
- **Worker scans:** tool overdue, dues reminders (due date then weekly), service due, straw-reaper prompt (once per field and season).
- **X-Mock is gone**: `core/mock.py` removed, a test asserts no route carries `x-mock`.
- **Migration 0002**; tests run `alembic upgrade head`, so it is exercised.
- **Image:** pango, harfbuzz, fontconfig, Noto and Lohit Devanagari fonts, `weasyprint==66.*` (rebuilt, built OK).
- **Tests:** `test_field_money.py` (AT-11..AT-25 plus weather hold, return-leg restore, EMI/subsidy, dues reminders, public bill/PDF), `test_security.py`. Acceptance numbers verified: Rs 4,000 (5 h minus 1 non-billable at Rs 1,000/h), Rs 750 refund after Rs 250 damage, Rs 12,700 less Rs 3,000 = Rs 9,700. Full suite 53 passed, `ruff` clean.
- **Known gaps:** live adapters untested without keys; the PDF test checks the PDF header and size, not the glyph rendering (eyeball one bill); `request.group_size` still not used for pricing.

## Database revision

- Migrations 0003 through 0005 retire fuel logging and allocation, remove the unused payroll table and two reporting views, and move queue override history into the append-only audit log.
- Field and request acreage use saved conversion factors. Inherited request acreage and historical rounding differences are preserved. Invoice header totals come from posted invoice lines.
- Fleet running costs include wages, maintenance and parts, and other approved expenses. EMIs remain separate.

## Frontend (frontend/, NOT committed)
- **Phase A done:** scaffold, typed fetch wrapper (refresh + Idempotency-Key), auth, routes, SSE, Hindi/English dictionary, Today, Inbox + slot picker, Board, Queue.
- **Phase B done:** Farmers, Jobs (+disputes, downtime approval, invoice), Tools (checkout/checkin), Fleet (+tickets, parts, pre-season), Khata (dues, payments, invoices, ledger, reminders, write-off, void), Analytics (fleet, collections, season, payroll, expenses, CSV, share), Settings (general, tariffs, services, district units, users, templates), System (integrations, job queue).
- **Phase C done:** `/p/bill/:token` (UPI QR from `upi_qr_payload`, PDF, WhatsApp share), `/op` PWA (PIN login, jobs, one-step flow, meter photo to MinIO, OTP / tap+photo / refusal, downtime, breakdown, IndexedDB queue + `/op/sync` with client_key, shell service worker), `/p/queue/:token`, `/p/snapshot/:token`.
- **Next:** nothing planned. Frontend complete pending your review.
- **Rules kept:** all business values from the API, dictionary holds UI chrome only (`src/i18n/dict.ts`, `dictB.ts`), types from `docs/openapi.json`. No fuel or diesel anywhere in the frontend (matches CHANGELOG-API 1.2).
- **Run:** `cd frontend && npm run types && npm run typecheck && npm run build && npm run check:hardcoded`; dev: `npm run dev` (port 5173).
- **Verified:** typecheck and build clean, every Phase B list endpoint returns 200 for the owner.
- **Phase C notes:** no fuel/diesel log in `/op` (removed from the API, see CHANGELOG-API). No OCR endpoint exists, so the operator types the meter value and the photo is the evidence. `bill_url`, `public_queue_url` and snapshot `url` from the API point at the API origin; the pages live at `/p/...` on the web origin, so serve the web app behind the same host (or add a web base URL setting later).
- **Phase C files:** `src/screens/public/*`, `src/screens/op/OpApp.tsx`, `src/lib/offline.ts`, `public/sw.js`, `public/manifest.webmanifest`. New dep: `qrcode`.

## WhatsApp automation (done, NOT committed)
- Onboarding on WhatsApp (name, village by number), simplified extraction (English notes + machine), automatic booking with numbered slot options, `wa_conversation` table + `inbound_event.transcript` (migration 0006).
- `/chats` + `/chats/{phone}` and a WhatsApp-style Chats screen (voice note player, transcript under it, toggle button).
- Invoice sends the bill link; public bill has "pay cash to operator" (`POST /p/bill/{token}/cash`).
- Frontend: global thin green scrollbars + smooth scroll, sidebar collapse animates width with fading labels, Inbox list/slot panels sticky and sized to the viewport, Inbox detail shows notes + assigned machine instead of the field-by-field extraction.
- Tests: `tests/test_whatsapp_flow.py` (onboarding, auto-confirm, slot offer, no double booking, chats); intake tests updated for registered numbers.
