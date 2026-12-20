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
| 2 | Session security and 30-minute staff idle logout | DONE, tests in `backend/tests/test_sessions.py` | see "Security design"; `components/SecurityGate.tsx` |
| 4 | Feedback | Built by a worker, see `docs/FEEDBACK.md` (if missing, the worker did not finish: check `backend/app/feedback/`, `0008_feedback.py`, `FeedbackScreen.tsx`) | |
| 5 | Inbox search (`q`), newest first (`order=newest|oldest`), chats open on latest | DONE | `intake/service.py inbox_page`, `InboxScreen.tsx`, `ChatsScreen.tsx` |
| 7 | Bills highest number first (staff list + farmer bill page) | DONE | `billing/router.py list_invoices`, `billing/public.py` |
| 8 | One bill per verified task, WhatsApp payment request, per-bill payment and PDF sections | Staff can create a bill from Jobs. The auto-invoice helper exists, but job verification does not invoke it. | `billing/service.py`, `billing/public.py`, `screens/staff/JobsScreen.tsx`, `screens/public/BillPage.tsx` |
| 3 | Collections = Fleet + Tools (`/collections/fleet`, `/collections/tools`) | DONE | `screens/staff/CollectionsShell.tsx`, `App.tsx`, `Layout.tsx` |
| 6 | Payroll and Expenses separate screens | DONE | `PayrollScreen.tsx`, `ExpensesScreen.tsx` |
| 1 | Lazy loading: every screen is a lazy chunk, board groups collapse (only groups with work today open), forecast loads on click, slot list shows 3 | DONE | `App.tsx`, `BoardScreen.tsx`, `TodayScreen.tsx`, `SlotPicker.tsx` |
| 9 | PWA over ngrok: prod server, manifest `crossorigin=use-credentials`, service worker, MinIO via the ngrok host | Production server started on port 5173. Public PWA assets and API proxy respond. Phone install still needs a device check. | `frontend/scripts/serve.mjs`, `public/sw.js`, `.env` |

## Follow-up status

- Recreated API and worker with the current environment and checked migration `0009`. Regenerated OpenAPI and TypeScript types, which matched the committed copies. Fixed Feedback screen imports so the production build passes.
- Added bill selection to Khata, a PIN change screen under the operator menu, per-invoice PDF sections and a WhatsApp feedback request action on verified jobs.
- Added regression coverage for inbox search, numeric invoice order and pagination, targeted payments, grouped bill HTML and the auto-invoice helper. Automatic invocation from job verification still needs a backend change. The demo uses the manual invoice action.
- Updated the API, SSE and demo docs. The live WhatsApp voice-note check needs a test phone and sender. The automated feedback flow uses a fake delivery and transcription.
- Operator seed PINs are unchanged. Accounts can rotate their PIN from the new screen. The team commits the follow-up diff per `CLAUDE.md`.

## Security design (done)
- Passwords/PINs: bcrypt. Policy in `core/security.py` (`password_problem`: 10+ chars, not common, letters plus digit/symbol; `pin_problem`: 4-6 digits, not 1234/0000).
  Enforced on create/patch user and on `POST /auth/change-password`.
- Sessions: table `auth_session` (migration `0009`). Refresh token is **rotated on every use**; replaying an old one revokes the session
  (30 s grace for parallel tabs in cookie mode). Access tokens carry `sid`; revoked sessions fail immediately. `POST /auth/logout`, `/auth/logout-all`.
- Browser model: send header `X-Auth-Mode: cookie` and `X-Auth-Realm: staff|operator`. The refresh token then lives only in an
  HttpOnly, SameSite=Strict cookie (`dharti_rt_<realm>`, path `/api/v1/auth`); the access token is kept in memory only.
  localStorage holds only the marker `dharti.session.<realm>=1`. Nothing secret is visible in DevTools Application storage.
- SSE no longer takes `?access_token=`: use `POST /auth/stream-ticket` (60 s ticket) then `/stream?ticket=`.
- Migration 0009 flags weak or default staff passwords with `must_change_password=true`. Staff sign in without a password-change prompt.
- Login: constant-time dummy bcrypt for unknown users, per-IP+user limiter, account lockout (existing), audit events `auth.login`, `auth.refresh_reuse`, `auth.password_changed`.
- API headers: nosniff, DENY framing, HSTS on https, `Cache-Control: no-store` on `/api/*`, CSP `default-src 'none'` on JSON, 2 MB body cap.
- `/docs` and `/openapi.json` are OFF unless `ENABLE_DOCS=true` (tests set it). Startup logs warnings for default secrets and refuses
  to start with default JWT/public-link secrets when `APP_ENV=production`.
- Auth requests are excluded from the idempotency middleware (they used to persist token bodies in `idempotency_key`).
- Example credentials in OpenAPI schemas were replaced with neutral ones.

## Serving, ngrok and PWA
- ngrok points at port 5173, served by `frontend/scripts/serve.mjs`. Start it with `cd frontend && npm start`.
- Set `MINIO_PUBLIC_ENDPOINT` to the ngrok host and `MINIO_PUBLIC_SECURE=true` for signed HTTPS URLs. Keep `MINIO_SECURE=false` for the internal HTTP connection. Recreate API and worker after editing the environment.
- Manifest link needs `crossorigin="use-credentials"` behind the ngrok free interstitial (cookie must be sent on the manifest fetch).
