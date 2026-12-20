# Handoff: overhaul round of 2026-12-20

Read `CLAUDE.md` (backend rules) first. This file says what was asked, what is done, and what is left, so another
engineer or AI can continue. Update the status table whenever you finish an item.

## How to run / verify
- Stack: `docker compose up -d` (db, minio, api, worker). The api container mounts `./backend` but has **no auto reload**: restart it with
  `docker compose restart api worker` after backend edits. Migrations run on api start (`alembic upgrade head`).
- Backend tests: `make test` (uses DB `dharti_test`, never the dev DB). Single file:
  `docker compose run --rm -T --no-deps api pytest -q tests/test_sessions.py`.
- OpenAPI + frontend types: `make openapi` then `cd frontend && npm run types`. Then `npx tsc --noEmit` and `npm run check:hardcoded`.
- Frontend: `cd frontend && npm run build`. Mobile testing goes through ngrok to port 5173 (see "Serving" below).

## The request (owner's words, summarised)
1. Lazy loading: loading is very slow. Graphs/schedules should show only the active date and collapse the rest.
2. Passwords are exposed/easy to compromise via browser inspect: add security measures. Make system security high.
3. Under "Collections" put Fleet and Tools.
4. Farmer feedback: manual (phone call entry area) and automatic (WhatsApp text or voice note, transcribed), shown in a Feedback section to find why sales are low and where to focus.
5. Inbox: search; newest chat on top in Inbox and WhatsApp chats.
6. Payroll and Expenses must be separate screens.
7. Bills sorted by number, descending.
8. Billing logic: bill each completed task per day (not one extended multi-day bill), ask for payment then, and beautify the bill/payment screen.
9. PWA must work over the ngrok URL on mobile.
10. Operator screen: smoother, roomier, not compact.

## Status (end of session)
| # | Item | Status | Where |
|---|------|--------|-------|
| 10 | Operator app redesign | DONE, untested on a real phone | `screens/op/OpApp.tsx`, `lib/offline.ts`, `i18n/dictOp.ts`, end of `index.css` |
| 2 | Security (backend + frontend + change-password modal + 30 min idle logout) | DONE, tests in `backend/tests/test_sessions.py` | see "Security design"; `components/SecurityGate.tsx` |
| 4 | Feedback | Built by a worker, see `docs/FEEDBACK.md` (if missing, the worker did not finish: check `backend/app/feedback/`, `0008_feedback.py`, `FeedbackScreen.tsx`) | |
| 5 | Inbox search (`q`), newest first (`order=newest|oldest`), chats open on latest | DONE | `intake/service.py inbox_page`, `InboxScreen.tsx`, `ChatsScreen.tsx` |
| 7 | Bills highest number first (staff list + farmer bill page) | DONE | `billing/router.py list_invoices`, `billing/public.py` |
| 8 | One bill per completed task per day: auto-invoice when a job is VERIFIED, WhatsApp payment request, per-bill cards with own UPI pay button | DONE (setting `AUTO_INVOICE`, default true, tests run with false) | `billing/service.py auto_invoice`, `jobs/service.py`, `screens/public/BillPage.tsx` |
| 3 | Collections = Fleet + Tools (`/collections/fleet`, `/collections/tools`) | DONE | `screens/staff/CollectionsShell.tsx`, `App.tsx`, `Layout.tsx` |
| 6 | Payroll and Expenses separate screens | DONE | `PayrollScreen.tsx`, `ExpensesScreen.tsx` |
| 1 | Lazy loading: every screen is a lazy chunk, board groups collapse (only groups with work today open), forecast loads on click, slot list shows 3 | DONE | `App.tsx`, `BoardScreen.tsx`, `TodayScreen.tsx`, `SlotPicker.tsx` |
| 9 | PWA over ngrok: prod server, manifest `crossorigin=use-credentials`, new service worker, MinIO via the ngrok host | CODE DONE, must be started (below) | `frontend/scripts/serve.mjs`, `public/sw.js`, `.env` |

## REMAINING WORK (do these first)
1. `docker compose restart api worker` (applies migrations 0008 feedback, 0009 sessions). Then `make openapi && cd frontend && npm run types && npx tsc --noEmit && npm run check:hardcoded` and fix any type error (types in `src/api/schema.d.ts` were not regenerated after my last backend edits: `must_change_password`, `invoices` on the public bill, `q`/`order` on `/inbox`, `/auth/stream-ticket`, `/auth/change-password`).
2. Replace the dev server: stop `vite` on port 5173, then `cd frontend && npm start` (builds and serves `dist` on 5173 with proxy to `:8000` and MinIO `:9100`). ngrok keeps working unchanged. Hard-refresh the phone once (new service worker) and re-install the PWA.
3. Run `make test`; fix failures. Likely spots: tests that POST `/users` with weak PINs/passwords (now rejected by policy), tests that read `refresh_token` after cookie-mode login, anything using `/stream?access_token=`, docs/openapi tests (need `ENABLE_DOCS=true`, set in `tests/conftest.py`).
4. Add tests for: inbox `q` search, `/invoices` order (INV-10 before INV-9), auto-invoice (monkeypatch `settings.auto_invoice=True`, verify a job, expect an invoice + `completed_bill` outbox row).
5. Payment form (`KhataScreen.tsx PaymentForm`) still allocates oldest-first. Better: let staff pick which bill (per-day) the payment settles (API already accepts `allocations`).
6. Operators: add a "change PIN" screen in `OpApp.tsx` (endpoint `POST /auth/change-password` already works for PINs; operators with PIN 1234 are not forced).
7. Weak default logins: owner/manager/mechanic are forced to change password on next sign-in (migration 0009). Operators still have PIN 1234 from the seed.
8. PDF bill (`billing/public.py render_html`) is still one flat table: render one section per bill number to match the new page.
9. Check the Feedback screen end to end with a real WhatsApp voice note, and add it to `docs/DEMO_SCRIPT.md`.
10. Update `docs/CHANGELOG-API.md` (additive changes: `/auth/logout`, `/auth/logout-all`, `/auth/change-password`, `/auth/stream-ticket`, `MeOut.must_change_password`, `RefreshIn.refresh_token` optional, `/inbox` `q` + `order` (default now newest first), `/invoices` order, `PublicBillOut.invoices`, `PublicBillLine.invoice_number`) and `docs/EVENTS.md` (SSE needs a `ticket`).
11. Never committed: 54+ files of the owner's earlier work plus all of this are uncommitted. Review `git diff` and commit in logical pieces (CLAUDE.md says the team commits).

## Security design (done)
- Passwords/PINs: bcrypt. Policy in `core/security.py` (`password_problem`: 10+ chars, not common, letters plus digit/symbol; `pin_problem`: 4-6 digits, not 1234/0000).
  Enforced on create/patch user and on `POST /auth/change-password`.
- Sessions: table `auth_session` (migration `0009`). Refresh token is **rotated on every use**; replaying an old one revokes the session
  (30 s grace for parallel tabs in cookie mode). Access tokens carry `sid`; revoked sessions fail immediately. `POST /auth/logout`, `/auth/logout-all`.
- Browser model: send header `X-Auth-Mode: cookie` and `X-Auth-Realm: staff|operator`. The refresh token then lives only in an
  HttpOnly, SameSite=Strict cookie (`dharti_rt_<realm>`, path `/api/v1/auth`); the access token is kept in memory only.
  localStorage holds only the marker `dharti.session.<realm>=1`. Nothing secret is visible in DevTools Application storage.
- SSE no longer takes `?access_token=`: use `POST /auth/stream-ticket` (60 s ticket) then `/stream?ticket=`.
- Weak/default accounts (owner123, manager123, mechanic123...) get `must_change_password=true` by migration 0009. The UI must force
  `POST /auth/change-password` (use `useAuth().changePassword`). Operators with PIN 1234 are not forced.
- Login: constant-time dummy bcrypt for unknown users, per-IP+user limiter, account lockout (existing), audit events `auth.login`, `auth.refresh_reuse`, `auth.password_changed`.
- API headers: nosniff, DENY framing, HSTS on https, `Cache-Control: no-store` on `/api/*`, CSP `default-src 'none'` on JSON, 2 MB body cap.
- `/docs` and `/openapi.json` are OFF unless `ENABLE_DOCS=true` (tests set it). Startup logs warnings for default secrets and refuses
  to start with default JWT/public-link secrets when `APP_ENV=production`.
- Auth requests are excluded from the idempotency middleware (they used to persist token bodies in `idempotency_key`).
- Example credentials in OpenAPI schemas were replaced with neutral ones.
- Existing dev DB: after `docker compose restart api` the migration runs; owner/manager/mechanic must set a new password at next login.

## Serving, ngrok and PWA (TODO notes for whoever continues)
- ngrok points at port 5173, which is currently `vite` (dev server): slow over a tunnel. Replace with a production build served by
  `frontend/scripts/serve.mjs` (static, gzip, immutable cache for hashed assets, proxies `/api`, `/legal` and the MinIO bucket path).
- MinIO presigned URLs use `MINIO_PUBLIC_ENDPOINT=localhost:9100`, which a phone cannot reach, so operator photo uploads fail on mobile.
  Fix: set `MINIO_PUBLIC_ENDPOINT` to the ngrok host, `MINIO_SECURE=true`, and proxy `/<bucket>/...` to MinIO unchanged (keep Host).
- Manifest link needs `crossorigin="use-credentials"` behind the ngrok free interstitial (cookie must be sent on the manifest fetch).
