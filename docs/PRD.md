# Dharti Agri Rentals PRD

Dec 19, 2026 · @V J

## 1. Overview

We are building a rental-business operating system for Dharti Agri Rentals. It takes a farmer from a Hindi voice note or a missed call to a verified job and a settled khata. Three things set it apart: voice-first intake for farmers who never install an app, database-enforced capacity so no machine is promised twice, and a ledger that matches cash to work done.

**Business:** about 1,200 small farmers in 40 villages near Indore. Fleet: 8 tractors, 5 seed drills, 2 combine harvesters, 2 straw reapers, a store of small tools, 10 operators. Crops: soybean (kharif), wheat (rabi).

**Source documents:** the Makeaton problem statement *Agri Equipment Rental Management System* (pp. 1–5) and an earlier draft PRD (v1.0). This PRD supersedes that draft. It keeps the draft’s human-in-the-loop AI boundary and finance definitions, and adds the architecture, UX and build plan.

### Problem

| Today | Cost |
| --- | --- |
| Requests come by call, missed call and WhatsApp voice note, and get forgotten | Lost bookings, angry farmers |
| Schedule lives in a diary only the manager can read | Double-booking, idle machines |
| Area and hours noted on paper in bigha or acres | Disputes at payment time |
| Dues kept in a paper khata, chased after the mandi sale | Bad debt, no cash visibility |
| No revenue or cost per machine | Owner can’t tell which assets earn |

### Goals

1. **Zero lost requests:** every call, missed call, WhatsApp message and voice note becomes a tracked record within seconds.
2. **Zero double-booking:** tractor, implement and operator are reserved together in one transaction, enforced by the database.
3. **Bills nobody argues with:** every invoice line traces to a meter photo, area record and farmer confirmation.
4. **Visible economics:** income, running cost, utilisation and dues per machine and per village, for today, this week and this season.
5. **Farmer-friendly:** farmers need nothing but a phone. All farmer messages are in simple Hindi.

### Non-goals

- A public marketplace, multi-centre network or FARMS integration
- Online payment collection (UPI is recorded and verified by staff, not processed)
- Autonomous AI booking: AI drafts, humans confirm
- Loan underwriting, used-equipment trading
- Native mobile apps (the operator app is a PWA)

### Success metrics

| Metric | Target | Where measured |
| --- | --- | --- |
| Inbound events without a linked request or callback task | 0 | Intake inbox |
| Conflicting reservations | 0, enforced by constraint | Race test |
| Median time from request to confirmation (working hours) | Under 10 minutes | Booking timestamps |
| Jobs closed with farmer confirmation | 100% | Job cards |
| Invoices disputed | Tracked; baseline first | Disputes |
| Machine utilisation | Shown per asset, with denominator stated | Analytics |
| Dues older than 30 days after mandi date | Shown by village | Collections view |

## 2. Users, roles and permissions

Five staff roles log in. Farmers never log in: their phone number is their identity, verified by OTP over WhatsApp when it matters.

| Role | Surface | Can do | Cannot do |
| --- | --- | --- | --- |
| Owner | Staff dashboard | Everything; rates, tax, users, hours; financial and analytics views; approve refunds, voids, write-offs | Nothing restricted |
| Manager / reception | Staff dashboard | Review inbox, edit drafts, confirm bookings, reorder queue with a reason, record payments, check tools in and out | Change rates, void posted entries, see payroll |
| Operator | Operator PWA | See only assigned jobs; start, close out, report breakdown | See other jobs, prices beyond own job, ledger |
| Mechanic / store | Staff dashboard (mechanic view) | Service tickets, parts stock, release machines after repair, tool returns | Bookings, money |
| Farmer | WhatsApp, phone, bill link | Request, receive confirmations and bills, confirm work by OTP, reply to reminders | Log in, see other farmers |
| AI agent (system actor) | Internal API | Create drafts, callback tasks, read service catalogue and the caller’s own saved fields after identity check | Reserve resources, create invoices, take payments, run arbitrary queries |

**Rules**

- Permissions are enforced in the API (role-checked dependencies), never only in the UI.
- Every state change records actor, timestamp and reason where required, in an append-only audit log.
- Operator devices show farmer name, village, field location and phone only for that operator’s assigned jobs, and only until the job closes.

## 3. Product concept and demo narrative

The product rests on one idea: **farmers talk, the system structures, staff confirm, the database guarantees.** AI removes the typing. Humans keep the promises. Postgres makes the promises impossible to break.

### Product principles

1. **Capture first, process second.** Every inbound contact is saved before any AI runs. A failed AI step never loses a request.
2. **AI drafts, humans confirm.** The AI never reserves capacity or quotes outside the tariff. An AI acknowledgement always says “received, not yet booked”.
3. **The database is the referee.** No double-booking, no edited balances, no duplicate messages: enforced by constraints, append-only tables and idempotency keys, not by UI checks.
4. **Bills come only from evidence.** Meter photos, area, farmer OTP. No hand-typed amounts.
5. **Fair and visible.** Queue order is the original receipt time. Any jump needs a reason that is logged and shown.
6. **Built for the field.** Large touch targets, Hindi labels, offline capture, minimal typing.

### The three demo moments (P0)

1. **Intake.** A volunteer sends a Hindi WhatsApp voice note: *“Rampur se bol raha hoon, 12 bigha soybean, kal seed drill chahiye.”* The system drafts the request (machine, 12 bigha = 7.5 acres by district factor, date). When it is complete and a machine, tractor and operator are free, it is **booked automatically**, with no staff step, and a Hindi confirmation with reference, time window and estimated price arrives on the phone. If something is missing the farmer is asked for it on WhatsApp (AI-written), and only unclear or conflicting requests reach the staff inbox.
2. **The rain trigger.** The manager flips “Sowing window open” (100 mm reached). A script fires 20 simultaneous seed-drill requests at 8 tractors. Exactly 8 confirm; 12 join the public queue in receipt order. An operator is marked on leave and the board reshuffles. An attempted queue jump is blocked until a reason is entered, which shows in the audit log.
3. **Close-out to cash.** The operator, offline, photographs the hour meter (OCR reads it), logs area and a field photo, and the farmer confirms by OTP. Reconnect: it syncs without duplicates. An invoice is generated, the farmer pays ₹3,000 of ₹12,700 by UPI, and the khata shows ₹9,700 due on mandi day. The owner dashboard updates profit per machine and dues by village.

### The exception path (one, shown live)

A combine reports a broken belt mid-field. The machine is blocked, the mechanic is alerted, the three waiting farmers get a Hindi delay message, alternatives are suggested, and the service-overdue warning (80 engine hours late) shows why it happened.

### Optional demo extras (P2, only if time allows)

- After-hours AI voice receptionist answering a live call (Retell or Telnyx)
- A real missed-call webhook from a telephony provider (P0 uses a “Simulate missed call” button on the same handler)
- A live map-based travel-time API (P0 uses haversine distance × road factor)

## 4. Requirements: intake and AI receptionist

Priority key: **P0** demo-critical · **P1** operational depth · **P2** optional extra.

### INT-01 Unified intake (P0)

- Every inbound contact is written as an `inbound_event` row before any processing: WhatsApp text, WhatsApp voice note, missed call, voice call, staff walk-in or phone entry.
- Each event stores source, provider message ID (unique, so retried webhooks are ignored), phone number, raw payload, media reference and received timestamp.
- An event becomes a **request** (structured draft) or a **callback task** (missed call, unclear message). An event with neither is shown as “Unhandled” with an age timer.
- A missed call alone creates a callback task, never a booking. The farmer gets a Hindi WhatsApp: “We saw your call; we’ll call back shortly. Or send a voice note with your need.”
- Group requests (a sarpanch for 20 families) create one parent request with child line items, each linked to a farmer and field.

### INT-02 Voice note and message understanding (P0)

1. Download the media from WhatsApp and store it in object storage.
2. Speech-to-text (Hindi), provider chosen by pre-event benchmark.
3. LLM extraction into a strict JSON schema: farmer name, village, field reference, area value, area unit, crop, service, preferred date window, group size, notes. Each field carries a confidence score.
4. Validate against the schema and business rules (service in catalogue, date not in the past, unit known). Anything invalid or below the confidence threshold is flagged “Needs review”.
5. Match the phone number to an existing farmer. Saved fields are suggested, never silently applied.
6. Send the Hindi acknowledgement from a fixed template. Never LLM-generated text to farmers.

**Rules:** the model never converts bigha to acres (the backend does, from the district table). The model never quotes prices or dates; the backend fills them from tariff and availability. Caller speech is untrusted input and is never passed to tools that act.

### INT-03 Farmer identity and fields (P0)

- One farmer per verified phone number, with name, village, preferred language, group memberships and outstanding balance.
- A field stores the raw area and unit as the farmer said it, the district, the conversion factor used, canonical acres, location pin and crop by season.
- Fields can be amended with history. Past job quantities never change.
- A returning farmer is recognised by phone; staff see “Rampur field, 7.5 acres, soybean last kharif” and confirm in one tap.

### INT-04 After-hours AI voice receptionist (P2, optional)

- One business number. Configurable working hours, holidays and closures (Asia/Kolkata). Outside hours, or on overflow timeout, the AI agent answers.
- The agent says it is automated, speaks Hindi, asks one short question at a time, repeats key fields back, and allows corrections.
- It creates a request marked *Pending staff review* and says clearly: “Request received, not yet booked. Staff will confirm in the morning.”
- On silence, dropped call or repeated low confidence, it saves partial details and creates a callback task.
- Recording and transcript retention are configurable; consent is asked when audio is kept.

### INT-05 Morning review inbox (P0)

- One inbox for all sources, sorted by original receipt time. Columns: received, source icon, farmer and village, service, preferred date, confidence, missing fields, duplicate warning, callback status.
- Filters: village, service, source, review state, urgency.
- Actions: play audio, read transcript, edit any extracted field, link or create farmer and field, mark duplicate and merge (history kept), request clarification (sends a Hindi WhatsApp question), reject with reason, convert to booking.
- The queue never resets at opening time. The original receipt time is what decides fair order.

## 5. Requirements: scheduling and bookings

### SCH-01 Service catalogue and resource bundles (P0)

Each service declares which resources it reserves together. This is the core rule of the system.

| Service | Reserves | Billing unit | Rate |
| --- | --- | --- | --- |
| Tractor + Rotavator | Tractor + rotavator + operator | Hour (hour meter) | ₹1,000 / hour, operator and diesel included |
| Seed Drill | Tractor + seed drill + operator | Acre (confirmed area) | ₹900 / acre |
| Combine Harvester | Combine + operator | Acre (confirmed area) | ₹2,000 / acre |
| Straw Reaper | Tractor + straw reaper + operator | Acre | Configurable (not given in brief) |
| Small Tools | Tool unit only | Day | ₹300 / day + ₹1,000 deposit |

Rates live in a seasonal tariff table. Each booking stores a **snapshot of the agreed quote**, so later tariff changes never alter past bookings.

### SCH-02 Capacity-aware slot suggestion (P0)

- Estimated duration = area × work rate for that service (acres per hour, configurable) + setup time.
- Travel buffer = distance from the previous job’s field (or depot) × road factor ÷ average tractor speed. Applied before and after the job.
- Candidate resources must be: the right type, compatible with each other, operator authorised for that machine and on shift, and not blocked for maintenance or leave.
- The system suggests the earliest 3 feasible slots in the farmer’s preferred window, with the exact tractor, implement and operator named.

### SCH-03 Atomic reservation, no double-booking (P0)

- Confirming a booking inserts one reservation row per resource, all in a single database transaction.
- Each reservation has a `tstzrange` slot including travel buffers. A Postgres constraint `EXCLUDE USING gist (resource_id WITH =, slot WITH &&)` makes overlapping reservations for the same resource impossible.
- If any insert fails, the whole booking rolls back and the UI offers the next feasible slot.
- Operator leave, “gone home to sow” and maintenance blocks are rows in the same table, so they also block allocation.

### SCH-04 Fair queue and surge mode (P0)

- Requests that cannot be served now are **waitlisted** in order of original receipt time, per service.
- When capacity frees up (cancellation, completion ahead of time, a repaired machine), the system offers the slot to the first eligible waitlisted request.
- Manual reordering requires a reason from a fixed list plus a free-text note. It is written to the audit log and shown as a badge on the queue board.
- Group bookings get their agreed group rate but do **not** jump the queue automatically.
- **Surge mode:** the manager flips “Sowing window open” (configurable trigger; default note: 100 mm rain advisory). Surge mode clusters waitlisted requests by village to cut travel, shows a public queue view, and sends each farmer their queue position in Hindi.

### SCH-05 Booking lifecycle (P0)

`WAITLISTED → CONFIRMED → DISPATCHED → IN_PROGRESS → COMPLETED → VERIFIED → INVOICED → CLOSED`

Exceptions: `RESCHEDULED`, `CANCELLED`, `INTERRUPTED` (breakdown, weather), `DISPUTED`.

- State changes are only allowed along defined transitions, enforced in the service layer and recorded in the audit log.
- The requested time is never changed silently. A reschedule needs farmer agreement, recorded as a WhatsApp reply or a staff note.
- Each transition that matters to the farmer sends a Hindi WhatsApp message via the outbox: confirmed, operator on the way, completed with bill link, rescheduled, cancelled.

### SCH-06 Weather and rescheduling (P1)

- A manager-applied “weather hold” on a date and villages interrupts the affected bookings, proposes new slots and notifies farmers after approval.
- Optional: a rainfall API feed shows cumulative rainfall per district as an advisory. The trigger stays a human decision.

### SCH-07 Post-harvest straw-reaper prompt (P1)

- When a combine job reaches `VERIFIED`, the system creates a linked straw-reaper **request** (not a booking) and sends the farmer a Hindi message offering a slot, with a note that burning stubble in MP costs Kisan Samman Nidhi and MSP sales for a year.
- The farmer’s reply or a staff action converts it into a booking. No duplicate prompts per field per season.

## 6. Requirements: field operations, tools, maintenance, workforce

### OPS-01 Operator job execution (P0)

- The operator sees only their assigned jobs for today and tomorrow: farmer, village, field pin, service, implement, expected duration, farmer phone (tap to call).
- Job steps, each one tap: **Start travel → Arrived → Start work → End work → Farmer confirms → Done.**
- At start and end: hour-meter photo plus reading. OCR (LLM vision) pre-fills the digits; the operator corrects if wrong. The end reading must be greater than the start reading.
- At end: area covered (acres, or the farmer’s unit converted), finished-field photo, GPS point.
- **Downtime** (stuck in black soil, waiting for the farmer, breakdown) is logged as its own entry with reason and minutes. A billing policy decides whether it is billable; the default is non-billable with manager approval.
- **Farmer confirmation:** a 4-digit OTP sent to the farmer’s WhatsApp, typed into the operator’s phone. If the farmer has no phone, they tap “I agree” on the operator’s screen and the operator photographs them with the field. Refusal moves the job to `DISPUTED` with both readings kept.
- **Offline-first:** everything above works with no network. Drafts are queued in IndexedDB with a client-generated idempotency key and synced when the network returns. A synced draft can never create or move a reservation.

**Acceptance:** hour meter 1,204.0 → 1,209.0 (5 hours) with 1 approved non-billable hour at ₹1,000/hour produces ₹4,000.

### TOOL-01 Small-tool custody (P1)

- Each sprayer or pump has an asset ID and a printed QR code.
- **Check-out:** scan QR, pick the farmer, note condition (Good / Minor wear / Damaged, plus photo), record the deposit (₹1,000) and the due date.
- **Check-in:** scan QR, note condition, the system calculates rental days, late days (charged as a separate line) and any damage deduction.
- The deposit is a separate ledger account. It is never counted as revenue. Only an approved damage deduction is settled against it; the rest is refunded.
- Dashboard tiles: tools out, tools due today, tools overdue (with farmer and days late), damage disputes open.
- Overdue tools trigger daily Hindi WhatsApp reminders and a staff callback task after 3 days.

**Acceptance:** a ₹1,000 deposit with an agreed ₹250 damage deduction refunds ₹750. Unpaid rent and late days are listed as separate lines, never taken silently from the deposit.

### MNT-01 Maintenance and breakdowns (P1)

- Each machine has service intervals by engine hours and by date (whichever comes first), service history and current engine hours (updated from verified job readings).
- Status bands: OK, due soon (within 10% of the interval), overdue. Overdue machines show a warning at booking; a configurable rule can block them.
- **Parts stock:** item, quantity, reorder level, machines it fits. A **pre-season report** lists parts needed for the services forecast in the next season, compared with stock.
- **Breakdown flow:** operator taps “Breakdown” (reason, photo, location) → machine is blocked from new assignments → mechanic and manager notified → affected bookings listed with suggested alternatives → farmers notified in Hindi after manager approval → mechanic logs labour and parts → manager releases the machine.

### EMP-01 Staff and operators (P1)

- Operator profile: machines authorised, shifts, leave, phone.
- Leave and “away” entries are reservations of the operator, so they block allocation automatically.
- Verified working hours come from job timestamps. Payroll uses configured wage rules (per hour or per day plus overtime).

## 7. Requirements: finance and analytics

### FIN-01 Job-to-invoice (P0)

- An invoice line is generated only from a `VERIFIED` job, using the booking’s tariff snapshot: hours from the hour meter minus approved non-billable time, acres from confirmed area, days from tool custody.
- Lines can include group discounts, late days, damage charges and approved adjustments. Each line links to its job and evidence.
- One consolidated **farmer statement** lists every job with date, service, acres or hours, rate and amount, plus payments and balance. It is shared as a Hindi bill link (signed URL, no login) and a PDF.
- Tax rate is a configured value, set to 0% for machine hire (renting agro machinery is nil-rated under GST). The bill states “No GST applicable”.

### FIN-02 Khata: payments and dues (P0)

- The ledger is **append-only**. Balances are always computed from entries; no balance field is ever edited. Corrections are reversing entries with actor and reason.
- Payment methods: cash, UPI (staff record the UPI reference and mark it verified), and “pay after mandi sale” credit with an expected due date.
- Partial payments are allowed and can be allocated across several invoices (oldest first by default).
- **Reminders:** a Hindi WhatsApp reminder schedule runs until the balance is zero: on the due date, then weekly. Each reminder is logged against the farmer.
- Refunds, voids and write-offs need owner approval.

**Acceptance:** a verified ₹12,700 invoice with ₹3,000 paid leaves ₹9,700 outstanding. The dashboard shows ₹12,700 earned and ₹3,000 collected, never ₹12,700 in cash. Deposits reconcile separately.

### FIN-03 Operator pay, EMIs and subsidy (P1)

- **Operator pay:** verified hours per operator per period × wage rule, with overtime; exported as a pay sheet.
- **Loan EMIs:** per machine loan with lender, EMI amount, due day and paid status. Shown as financing cost, separate from running cost.
- **Subsidy claim:** the new harvester’s 40% subsidy claim as a workflow: Draft → Submitted → Under review → Approved → Disbursed (or Rejected), with documents, claimed amount, dates and notes. The system never assumes approval.

### AN-01 Owner dashboard (P0 for core tiles, P1 for the rest)

Definitions, so the numbers never mislead:

- **Revenue earned** = posted invoice lines, excluding deposits and reversals.
- **Collected** = payments received.
- **Running cost per machine** = operator wages for its jobs + maintenance and parts + other approved expenses.
- **Contribution** = machine revenue − machine running cost. EMIs and fixed costs are shown separately.
- **Utilisation** = hours working ÷ hours available (shift hours minus maintenance blocks). The denominator is always shown.

| View | Shows |
| --- | --- |
| Today | Jobs today by status, open requests, unhandled events, available machines, tools overdue |
| Fleet | Utilisation, revenue, running cost and contribution per machine; idle days; services due |
| Collections | Earned vs collected; dues by village and farmer; ageing (0–30, 31–60, 60+ days after due date); reminders sent |
| Season | Revenue by service and month; top villages; machines that made and lost money; EMI and subsidy status |

- Range filter: today, this week, this season, custom. Filters for village and machine.
- **Share:** export any view as CSV or PDF, or send a read-only snapshot link to the owner’s WhatsApp.

## 8. UX specification

Four surfaces: the staff dashboard (desktop-first), the operator PWA (phone-first, offline), the farmer’s WhatsApp conversation, and the public bill and queue pages. Each has one job and the fewest possible screens.

### Design principles

1. **One action queue per role.** Staff land on what needs doing, not on menus.
2. **Status is colour plus word plus icon.** Never colour alone (outdoor glare, colour blindness).
3. **Big targets in the field.** Operator buttons at least 56 px tall, one primary action per screen, thumb zone at the bottom.
4. **Hindi first for operators and farmers.** Operator PWA defaults to Hindi with an English toggle. Staff dashboard is English with a Hindi toggle (P1).
5. **Show the evidence.** Wherever a number appears (hours, acres, amount), a tap shows the photo, reading and confirmation behind it.
6. **Never a dead end.** Every error says what to do next; every empty state has one call to action.
7. **Numbers in Indian format:** ₹12,700 · 1,20,000 · dates as 19 Dec · times in 12-hour IST.

### Visual system

- Calm earth-toned palette: deep green primary, soil-brown secondary, warm off-white background. Status colours: green (confirmed / OK), amber (waiting / due soon), red (conflict / overdue / breakdown), blue (in progress), grey (closed).
- Typography: a Devanagari-capable sans (Noto Sans + Noto Sans Devanagari). Body 16 px on staff, 18 px on operator.
- Components: shadcn/ui on Tailwind for the staff dashboard; the same tokens on the PWA.
- Icons per source: WhatsApp, voice note, missed call, phone call, walk-in.

### Staff dashboard screens

| Screen | Purpose | Key elements |
| --- | --- | --- |
| Today (home) | What needs doing now | Counters (unhandled events, drafts to review, jobs today, tools overdue, machines down); action list sorted by urgency; live updates |
| Inbox | Turn inbound events into requests | Left: list sorted by receipt time with source icon, confidence chip, missing-field chips, duplicate badge. Right: audio player, transcript, editable extracted fields with confidence highlights, farmer/field match card, buttons Confirm slot / Ask farmer / Merge / Reject |
| Slot picker (drawer) | Confirm a booking | 3 suggested slots, each naming tractor, implement, operator, travel time and estimated price; “See more” opens the board; one Confirm button |
| Resource board | See and fix the schedule | Gantt by resource (rows: tractors, implements, combines, operators), day and week views; reservations coloured by status; travel buffers hatched; maintenance and leave blocks greyed; drag to reschedule (re-validated by server); conflicts impossible |
| Queue | Fair waitlist | Per-service list in receipt order with position numbers; surge-mode toggle; override button needs a reason; audit badges on moved items |
| Farmers | CRM | Search by name, phone, village; profile with fields, booking history, khata balance, messages |
| Jobs | Track execution | Kanban by state; job card with timeline, meter photos, area, OTP status and downtime |
| Tools | Custody | Grid of tool units (available / out / overdue / damaged); scan-QR check-out and check-in wizard |
| Fleet & maintenance | Machine health | Machine cards with engine hours, service status bar, next service; breakdown tickets; parts stock with reorder alerts; pre-season report |
| Khata | Money | Farmer balances, ageing buckets, record payment (amount, method, UPI ref, allocation), statements, reminder log |
| Owner analytics | Business view | Tiles: earned, collected, outstanding, contribution; charts: revenue vs cost per machine, utilisation per machine, dues by village, season trend; range and filters; Export and Share buttons |
| Settings | Configuration | Tariffs and seasons, district land units, work rates, working hours, users and roles, message templates, surge trigger |

### Operator PWA screens

1. **Login:** phone + 4-digit PIN; stays signed in on the device.
2. **My jobs:** today and tomorrow as large cards (village, farmer, service, time window, distance); an offline banner with the count of unsynced drafts.
3. **Job flow:** one full-screen step at a time with a progress bar — Start travel → Arrived → Meter photo (camera opens, OCR fills digits) → Working (timer, “Log downtime” button) → End meter photo → Area + field photo → Farmer OTP → Done.
4. **Quick actions** (always reachable): Report breakdown (big red button), Call farmer, Call manager.
5. **Sync state:** each draft shows queued / syncing / synced / needs attention.

### Farmer WhatsApp conversation

All messages in simple Hindi (Devanagari), short, with the reference number. Examples:

- Acknowledgement: "आपका अनुरोध मिल गया (AG-1042)। अभी बुकिंग पक्की नहीं है, हमारी टीम जल्द पुष्टि करेगी।"
- Confirmation: service, date, time window, operator name, estimated price, “reply 1 to cancel”.
- Queue position (surge mode): "आप कतार में 7वें स्थान पर हैं।"
- OTP for work confirmation; bill link; payment received; due reminder; delay or reschedule notice; straw-reaper offer.
- Interactive reply buttons where WhatsApp allows (Confirm / Change / Call me) so farmers tap instead of typing.

### Public pages (no login, signed links)

- **Bill page:** Hindi and English, job lines with acres or hours, payments, balance, UPI ID shown as text and QR for payment (recorded later by staff).
- **Queue page** (surge mode): service, position numbers with masked names ("रामू कु. — रामपुर"), estimated day.

### States every screen must handle

Loading (skeletons, not spinners), empty (one-line explanation + action), error (what failed + retry), offline (banner + queued count), conflict (“This slot was just taken — here are the next 3”), permission denied (who to ask).

### Accessibility

WCAG AA contrast, visible focus states, every icon labelled, forms usable by keyboard, nothing depending on hover.

## 9. Technical architecture

A modular monolith in Docker Compose: one FastAPI codebase run as two containers (API and worker), Postgres as the single source of truth for data, jobs and outgoing messages, and one React app serving both the staff dashboard and the operator PWA. It runs locally for the demo, with webhooks exposed through ngrok. The fallback is the team’s existing DigitalOcean server running the same Compose file.

*Diagram: Postgres is the single source of truth for data, jobs and messages (system architecture · 5 channels, API, worker, Postgres)*

Every channel talks to the API; the API and the worker never talk to each other directly, only through rows in Postgres (job queue and outbox).

### Stack

| Layer | Choice | Why |
| --- | --- | --- |
| API | FastAPI, Pydantic v2, SQLAlchemy 2 (async), Alembic | Typed, fast, team has shipped it |
| Worker | Same image, `python -m app.worker`: job loop on a Postgres `jobs` table with `FOR UPDATE SKIP LOCKED`, plus APScheduler for timed jobs | No Redis to run; jobs and data commit in one transaction |
| Database | PostgreSQL 16 with `btree_gist` | Exclusion constraints, ranges, JSONB |
| Object storage | MinIO locally (S3 API); DigitalOcean Spaces or Supabase Storage if deployed | Photos, voice notes, PDFs; signed URLs |
| Frontend | React + Vite + TypeScript, Tailwind + shadcn/ui, TanStack Query, React Router | Staff at `/`, operator PWA at `/op` |
| Offline | vite-plugin-pwa (service worker), IndexedDB via Dexie, sync queue with idempotency keys | Operators in low-network fields |
| Live updates | Server-sent events from FastAPI | Inbox, board and queue refresh without polling |
| Messaging | WhatsApp Cloud API (test number), webhook with signature check | Farmer intake and notifications |
| Speech-to-text | Sarvam, Whisper or Gemini, chosen by pre-event benchmark, behind one interface | Hindi voice notes |
| LLM | Claude or OpenAI with structured outputs (JSON schema), behind one interface | Extraction, meter OCR |
| Voice agent (P2) | Retell or Telnyx, reusing the team’s clinic-receptionist experience | After-hours calls |
| PDF | WeasyPrint (HTML to PDF) | Bills and statements |
| Auth | JWT access + refresh, bcrypt, role dependencies | Staff and operators |
| Tests | pytest + httpx; a concurrency test for reservations | Proves the guarantees |
| Dev tooling | Docker Compose, ngrok, Makefile, `.env` per service | One command to run |

### Containers (docker-compose.yml)

| Service | Image | Ports | Notes |
| --- | --- | --- | --- |
| `db` | postgres:16 | 5432 | Init script creates `btree_gist`; named volume |
| `minio` | minio/minio | 9000, 9001 | Bucket `dharti-media` created on start |
| `api` | ./backend | 8000 | Runs Alembic migrations on start, then Uvicorn |
| `worker` | ./backend | none | Job loop + scheduler; same env as API |
| `web` | ./frontend | 5173 (dev) / 80 (prod build via nginx) | Staff + operator PWA |
| `ngrok` (dev profile) | ngrok/ngrok | 4040 | Public HTTPS URL for WhatsApp webhooks |

### Backend modules (one package each)

`intake` · `ai` (STT, extraction, OCR adapters) · `farmers` · `fleet` · `scheduling` · `jobs` · `tools` · `maintenance` · `billing` (ledger, invoices, payments) · `analytics` · `notify` (outbox, templates, WhatsApp client) · `auth` · `audit` · `config`. Each module owns its models, schemas, service layer and router. Routers stay thin; rules live in services.

### Key patterns

1. **Inbound first.** Webhook handler verifies the signature, inserts `inbound_event` (unique on provider message ID), enqueues a job, returns 200 within 1 second. Processing happens in the worker.
2. **Transactional outbox.** Any business change that should message a farmer writes an `outbox_message` row in the same transaction. The worker sends it with retries and backoff, and records the delivery status. A message is never sent for a change that rolled back, and never sent twice.
3. **Exclusion constraint for capacity.** `reservation(resource_id, slot tstzrange, booking_id, kind)` with `EXCLUDE USING gist (resource_id WITH =, slot WITH &&) WHERE (status <> 'released')`. Booking confirmation inserts all resource rows in one transaction; a conflict raises and the API returns 409 with the next feasible slots.
4. **Append-only ledger.** `ledger_entry` rows are insert-only (no UPDATE or DELETE grants for the app role). Balances come from a view.
5. **Idempotency everywhere.** Webhooks keyed by provider ID; operator syncs and payment posts keyed by a client-generated `Idempotency-Key` header stored in an `idempotency_key` table.
6. **State machines in code.** Booking and job transitions are defined once as a table of allowed moves; every move writes an audit event.
7. **AI behind adapters.** `SpeechToText`, `Extractor` and `MeterReader` interfaces with one implementation each, plus a deterministic fake for tests and offline demos.

### Environments

- **Local demo (primary):** `docker compose --profile dev up`. Seed script loads a full season: 40 villages, 1,200 farmers (a realistic subset with history), the full fleet and 10 operators.
- **Fallback:** the same Compose file on the existing DigitalOcean server behind Caddy for HTTPS, replacing ngrok.
- **Demo safety:** a recorded backup video, and an `AI_MODE=fake` switch that replays canned transcripts if the network fails on stage.

## 10. Data model

All tables use UUID primary keys, `created_at` and `updated_at` in UTC, and soft references to the acting user where relevant. Money is stored as integer paise. Areas are stored as `numeric(8,3)` acres.

| Area | Table | Key columns | Invariants |
| --- | --- | --- | --- |
| Intake | `inbound_event` | source, provider\_msg\_id, phone, payload JSONB, media\_key, received\_at, status | Unique (source, provider\_msg\_id) |
| Intake | `request` | event\_id, farmer\_id?, parent\_request\_id?, service, extracted JSONB, confidence JSONB, missing\_fields\[\], state, received\_at | Receipt time never changes; merges keep history |
| Intake | `callback_task` | event\_id, phone, reason, due\_at, done\_by, done\_at |  |
| CRM | `farmer` | name, phone (unique), village\_id, language, group\_ids |  |
| CRM | `farmer_group` | name, leader\_farmer\_id, agreed\_rate\_rules JSONB |  |
| CRM | `field` | farmer\_id, village\_id, raw\_area, raw\_unit, district\_factor, acres, lat, lng, crop\_by\_season JSONB, version | Edits create a new version. Acres are derived using the saved factor. |
| CRM | `village` / `district_land_unit` | name, district, lat, lng / district, unit, acres\_per\_unit | One factor per district and unit |
| Fleet | `resource` | kind (tractor, rotavator, seed\_drill, combine, straw\_reaper, operator, tool), code, specs JSONB, engine\_hours, status |  |
| Fleet | `compatibility` | tractor\_id, implement\_id |  |
| Fleet | `operator_auth` | operator\_id, resource\_kind |  |
| Catalogue | `service` / `tariff` | name, bundle (resource kinds), billing\_unit, work\_rate / service\_id, season, rate\_paise, valid\_from, valid\_to |  |
| Scheduling | `booking` | request\_id, farmer\_id, field\_id, service\_id, quote\_snapshot JSONB, window, state, queue\_rank, group\_id | Transitions only via state machine |
| Scheduling | `reservation` | resource\_id, booking\_id?, kind (job, travel, leave, maintenance), slot tstzrange, status | `EXCLUDE USING gist (resource_id WITH =, slot WITH &&) WHERE status <> 'released'` |
| Scheduling | `audit_event` for queue overrides | booking, previous and new positions, reason code, note, actor | Insert only |
| Jobs | `job` | booking\_id, operator\_id, state, started\_at, ended\_at, meter\_start, meter\_end, acres\_done, farmer\_confirmed\_at, confirm\_method | meter\_end > meter\_start |
| Jobs | `job_evidence` | job\_id, kind (meter\_start, meter\_end, field, farmer), media\_key, ocr\_value, gps |  |
| Jobs | `downtime` | job\_id, reason, minutes, billable, approved\_by |  |
| Tools | `tool_checkout` | tool\_id, farmer\_id, out\_at, due\_at, in\_at, condition\_out, condition\_in, deposit\_paise | One open checkout per tool |
| Maintenance | `service_plan` / `service_ticket` / `part` / `part_movement` | interval\_hours, interval\_days / resource\_id, kind (preventive, breakdown), state, labour\_paise / name, qty, reorder\_level / part\_id, ticket\_id, qty | Stock = sum of movements |
| Staff | `staff_user` | name, phone, role, pin\_hash, password\_hash |  |
| Finance | `invoice` / `invoice_line` | farmer\_id, number, state / invoice\_id, job\_id?, checkout\_id?, kind, qty, unit, rate\_paise, amount\_paise | Lines only from verified sources. Invoice totals are the sum of stored line amounts. |
| Finance | `ledger_entry` | account (farmer\_receivable, deposit, revenue, cash, upi, refund), farmer\_id, amount\_paise (signed), ref\_type, ref\_id, actor\_id | Insert only; balances from views |
| Finance | `payment` / `payment_allocation` | farmer\_id, method, amount\_paise, upi\_ref, verified\_by / payment\_id, invoice\_id, amount\_paise | Allocations ≤ payment |
| Finance | `loan_emi` / `subsidy_claim` | resource\_id, lender, emi\_paise, due\_day / resource\_id, rate, amount\_paise, state, docs |  |
| Payroll | `wage_rule` | operator, hourly or daily pay, overtime rule | Period lines are calculated from verified jobs and wage rules |
| Platform | `outbox_message` | to\_phone, template, params JSONB, state, attempts, provider\_msg\_id |  |
| Platform | `job_queue` | kind, payload JSONB, run\_at, attempts, locked\_by, locked\_at | Picked with SKIP LOCKED |
| Platform | `idempotency_key` | key, route, response\_hash | Unique key |
| Platform | `audit_event` | actor, entity, entity\_id, action, before JSONB, after JSONB, reason | Insert only |
| Platform | `setting` | key, value JSONB | Hours, surge flag, thresholds |

**Views:** `v_farmer_balance`, `v_deposit_balance`, `v_dues_by_village`, `v_part_stock`. Fleet analytics calculate utilisation and machine economics for the requested range.

## 11. API, events and integrations

REST under `/api/v1`, JSON, JWT bearer auth, role checks per route. Errors follow one shape: `{code, message, details}`. Writes that can be retried accept an `Idempotency-Key` header. OpenAPI docs are generated at `/docs`.

### Endpoints (grouped)

| Group | Endpoints | Roles |
| --- | --- | --- |
| Webhooks | `GET/POST /webhooks/whatsapp` (verify + receive) · `POST /webhooks/voice` (P2) · `POST /webhooks/missed-call` (also used by the simulate button) | Signature-verified |
| Auth | `POST /auth/login` · `POST /auth/operator-login` (phone + PIN) · `POST /auth/refresh` | Public |
| Intake | `GET /inbox` · `GET/PATCH /requests/{id}` · `POST /requests/{id}/merge` · `/reject` · `/ask-farmer` · `POST /requests` (manual entry) · `GET/PATCH /callbacks` | Manager, owner |
| Farmers | `GET/POST /farmers` · `GET/PATCH /farmers/{id}` · `POST /farmers/{id}/fields` · `PATCH /fields/{id}` | Manager, owner |
| Scheduling | `POST /requests/{id}/slots` (suggest) · `POST /bookings` (confirm, atomic) · `PATCH /bookings/{id}` (transition) · `GET /board?from&to` · `GET /queue?service` · `POST /queue/override` · `PUT /settings/surge` | Manager, owner |
| Operator | `GET /op/jobs` · `POST /op/jobs/{id}/events` (start, arrive, meter, downtime, end, area) · `POST /op/jobs/{id}/otp` · `POST /op/jobs/{id}/confirm` · `POST /op/sync` (batch of offline drafts) · `POST /op/breakdown` · `POST /media/upload-url` | Operator |
| Tools | `GET /tools` · `POST /tools/{id}/checkout` · `POST /tools/{id}/checkin` | Manager, mechanic |
| Maintenance | `GET /fleet` · `GET/POST /tickets` · `PATCH /tickets/{id}` · `POST /tickets/{id}/release` · `GET/POST /parts` · `GET /reports/pre-season` | Mechanic, manager, owner |
| Billing | `POST /jobs/{id}/invoice` · `GET /invoices/{id}` · `POST /payments` · `GET /khata?village` · `POST /ledger/reversal` (owner) | Manager, owner |
| Analytics | `GET /analytics/{today,fleet,collections,season}?range&village&machine` · `GET /exports/{view}.csv` · `POST /share` | Owner |
| Public | `GET /p/bill/{token}` · `GET /p/queue/{token}` | Signed token |
| Live | `GET /stream` (SSE: inbox, board, queue, jobs channels) | Staff |

### Domain events (written to `audit_event`, fanned out via SSE and outbox)

`event.received` · `request.drafted` · `request.verified` · `booking.confirmed` · `booking.waitlisted` · `booking.rescheduled` · `booking.cancelled` · `job.started` · `job.completed` · `job.verified` · `job.disputed` · `invoice.posted` · `payment.recorded` · `tool.checked_out` · `tool.overdue` · `tool.returned` · `machine.breakdown` · `machine.released` · `service.due` · `queue.overridden` · `surge.toggled`

### Worker jobs

| Job | Trigger | Does |
| --- | --- | --- |
| `process_inbound` | New inbound event | Download media → STT → extract → validate → match farmer → create request or callback → queue acknowledgement |
| `send_outbox` | Every 2 s | Send pending messages, retry with exponential backoff (max 5), mark failed and raise a staff task |
| `promote_waitlist` | Capacity freed | Offer slot to the first eligible waitlisted booking |
| `tool_overdue_scan` | Daily 08:00 IST | Mark overdue, send reminders, create callbacks after 3 days |
| `dues_reminders` | Daily 10:00 IST | Reminder schedule for unpaid balances |
| `service_due_scan` | Hourly | Flag due-soon and overdue machines |
| `straw_reaper_prompt` | Combine job verified | Create linked request and send offer |

### Integrations

| Integration | Mode | Notes |
| --- | --- | --- |
| WhatsApp Cloud API | Live (test number, up to 5 recipient numbers registered) | Free-form replies within 24 hours of the farmer’s message, so no template approval needed for the demo |
| Speech-to-text | Live, adapter | Benchmark Sarvam vs Whisper vs Gemini on 10 real Hindi notes before the event |
| LLM | Live, adapter | Structured output with a JSON schema; temperature 0 |
| Telephony and voice agent | P2 | Retell or Telnyx; missed calls simulated in P0 |
| Rainfall feed | P2 | Advisory only (Open-Meteo or IMD) |
| Payments | Not integrated | UPI recorded and verified by staff |

## 12. Non-functional requirements and security

| Area | Requirement |
| --- | --- |
| Webhook latency | WhatsApp webhook returns 200 in under 1 s (insert + enqueue only) |
| Voice note to draft | Under 15 s for a 30-second note (STT + extraction) |
| Slot suggestion | Under 500 ms for one request against the full fleet |
| Concurrency | 20 simultaneous confirmations on 8 tractors: exactly 8 succeed, 0 overlaps |
| Offline | Operator flow fully usable offline; sync of 50 queued drafts in under 10 s; zero duplicates on retry |
| Low bandwidth | Operator PWA first load under 300 KB gzipped JS; photos compressed client-side to about 200 KB |
| Reliability | Outbox retries with backoff; failed sends raise a staff task; nothing is lost on a worker restart |
| Data integrity | Ledger and audit tables insert-only for the app role; money in integer paise; all times stored in UTC and shown in IST |
| Observability | Structured JSON logs with request ID; `/health` and `/ready`; a staff-visible “Integration status” panel (WhatsApp, STT, LLM last success) |

### Security and AI safety

- **Auth:** JWT (short-lived access, refresh token), bcrypt for passwords and operator PINs, rate-limited login.
- **Authorisation:** role dependency on every route; operators can only touch their own jobs (checked in the service layer, not just the route).
- **Webhooks:** verify the WhatsApp `X-Hub-Signature-256` HMAC; reject unsigned calls; dedupe on provider message ID.
- **AI boundary:** the model gets a transcript and the service catalogue; it returns JSON only. It has no database access and no tools that act. Output is validated with Pydantic and business rules before anything is stored. Caller speech is treated as untrusted (prompt-injection safe by design: the model’s output can only fill fields).
- **Confidence:** stored per critical field (area, unit, village, service, date); below threshold means staff must confirm.
- **Media:** private bucket; access only through short-lived signed URLs.
- **Privacy:** collect only what operations need; recordings and transcripts have a configurable retention period; farmer phone numbers are masked on public pages.
- **Payments:** never ask for UPI PINs or passwords; staff record and verify references.
- **Secrets:** `.env` files never committed; `.env.example` documents every variable.
- **CORS and headers:** allow only the web origin; standard security headers on the API.

## 13. Acceptance tests

Each test is automated in pytest unless marked *manual*. The ones marked **demo** are shown live.

| ID | Scenario (problem-statement scene) | Pass condition |
| --- | --- | --- |
| AT-01 **demo** | Hindi voice note: “12 bigha soybean, Rampur, seed drill, kal” (Calls before the monsoon) | Request drafted with village, 12 bigha → acres by district factor, crop, service, date; Hindi acknowledgement sent; confidence shown per field |
| AT-02 | Same webhook delivered twice | One inbound event, one request, one acknowledgement |
| AT-03 | Missed call | Callback task created, Hindi “we’ll call you back” sent, no booking |
| AT-04 | Returning farmer messages again | Matched by phone; saved field suggested, not re-asked |
| AT-05 | Sarpanch requests for 20 families | One parent request, 20 linked line items, group rate applied, no queue jump |
| AT-06 **demo** | 20 concurrent seed-drill confirmations, 8 tractors (After the 100 mm rain) | Exactly 8 confirmed, 12 waitlisted in receipt order, zero overlapping reservations |
| AT-07 | Seed-drill booking with a free seed drill but no free tractor | Not confirmable; next feasible slot offered |
| AT-08 | Operator marked on leave | Their future reservations flagged; no new assignment in the leave window |
| AT-09 **demo** | Manual queue jump | Blocked without a reason; with a reason, logged and badged |
| AT-10 | Travel buffer | Back-to-back jobs in villages 12 km apart cannot overlap their travel windows |
| AT-11 **demo** | Meter 1,204 → 1,209 with 1 approved non-billable hour (Stuck in the black soil) | Invoice line ₹4,000 |
| AT-12 | End meter lower than start | Job cannot be finalised |
| AT-13 | Farmer refuses confirmation | Job moves to DISPUTED; no invoice |
| AT-14 **demo** | Offline close-out then reconnect, sync sent twice | One job record, one set of evidence |
| AT-16 | Tool returned 3 days late with ₹250 damage (Whitefly in August) | Late days a separate line; ₹750 deposit refunded; deposit never counted as revenue |
| AT-17 | Tool overdue | Appears on overdue list; daily reminder sent; callback after 3 days |
| AT-18 **demo** | Combine breakdown mid-field (Wheat harvest in March) | Machine blocked; mechanic and manager alerted; 3 affected bookings listed; Hindi delay messages after approval |
| AT-19 | Machine 80 engine hours past service | Shown overdue; warning at booking |
| AT-20 | Combine job verified | One straw-reaper request and offer created; no duplicate on re-verify |
| AT-21 **demo** | ₹12,700 invoice, ₹3,000 UPI payment (The owner, after the wheat is sold) | Outstanding ₹9,700; dashboard shows earned ₹12,700, collected ₹3,000 |
| AT-22 | Payment allocated across 2 invoices | Oldest first; totals reconcile; ledger balance equals view |
| AT-23 | Correction to a posted payment | Reversal entry with actor and reason; original untouched |
| AT-24 | Owner analytics for this season | Per-machine revenue, running cost, contribution, utilisation with denominator, dues by village |
| AT-25 | Operator calls another operator’s job | 403 |
| AT-26 | Unsigned webhook | 401, nothing stored |
| AT-27 | LLM returns invalid JSON or an unknown service | Request flagged for review; nothing guessed |
| AT-28 *manual* | Bill link opened on a basic Android phone | Readable in Hindi, totals correct |

## 14. 24-hour build plan and Claude Code workflow

Contracts first, then four parallel lanes, a feature freeze at hour 21, and three hours of demo rehearsal. The plan assumes 4 people; with 3, lane D’s work is split between B and C and P1 tool and maintenance screens are cut to their API only.

### Lanes

| Lane | Owner | Scope |
| --- | --- | --- |
| A: Platform + scheduling | Strongest backend dev | Compose, DB, migrations, auth, audit, reservations + constraint, slot engine, queue, surge, race test |
| B: Intake + AI + messaging | Voice/WhatsApp dev | Webhooks, inbound events, STT/LLM adapters, extraction schema, Hindi templates, outbox, worker |
| C: Staff dashboard | Frontend dev | Today, Inbox, Slot picker, Resource board, Queue, Khata, Analytics, Settings |
| D: Operator PWA + money | Full-stack dev | PWA job flow, offline sync, OCR, invoices, ledger, payments, tools, maintenance, seed data |

### Timeline

| Hours | A | B | C | D |
| --- | --- | --- | --- | --- |
| 0–1 (all) | Read PRD, agree OpenAPI contract and DB schema, generate typed client | same | same | same |
| 1–4 | Compose, models, migrations, constraint, auth | WhatsApp webhook + inbound event + worker loop | App shell, design tokens, auth, Today | Seed script (villages, farmers, fleet, tariffs, district units) |
| 4–10 | Slot engine, atomic booking, queue, race test | STT + extraction + validation + acknowledgement | Inbox + slot picker (against mocks, then live) | Operator PWA job flow + media upload + OCR |
| 10–16 | Board API, surge mode, leave, breakdown rescheduling | Outbox, confirmations, reminders, missed-call simulate | Resource board + queue + farmer profile | Offline sync, invoice from job, ledger, payments, khata |
| 16–21 | Analytics views, audit, hardening | Straw-reaper prompt, tool reminders, `AI_MODE=fake` | Khata + analytics + settings, polish states | Tools check-in/out, maintenance tickets, pre-season report |
| 21–24 (all) | Feature freeze, bug bash against acceptance tests, demo rehearsal x3, backup video, pitch deck | same | same | same |

**Checkpoints:** hour 4, contracts and schema merged; hour 10, voice note to draft to confirmed booking works end to end; hour 16, close-out to invoice to payment works; hour 21, freeze. Anything not done at a checkpoint is cut, not chased.

### Claude Code workflow

1. **Repo layout:** `backend/` (FastAPI, `app/<module>/{models,schemas,service,router}.py`), `frontend/` (React), `infra/` (Compose, init SQL), `docs/` (this PRD as markdown, OpenAPI file, demo script), `CLAUDE.md` at the root.
2. **CLAUDE.md** holds the non-negotiables so every session follows them: stack and versions; money in paise; times in UTC; ledger and audit insert-only; every booking goes through `scheduling.service.confirm_booking`; never call WhatsApp directly, always write to the outbox; every write route takes an idempotency key; tests required for each acceptance test ID touched.
3. **Contract first:** generate `docs/openapi.yaml` and the Alembic baseline in hour 0–1, commit them, then each lane runs its own Claude Code session (separate git worktree or branch) against that contract. The frontend generates its typed client from the OpenAPI file.
4. **Prompt per task, referencing PRD IDs:** e.g. “Implement SCH-03 and AT-06 exactly as in docs/PRD.md; add the race test first.” Keep tasks small enough to review in 10 minutes.
5. **Tests as the gate:** a lane merges only when its acceptance tests pass in CI (`make test` in the Compose stack).
6. **Merge every 2 hours** to `main`; one person (lane A) resolves migration conflicts.

### Before the event (setup only, no product code)

- [ ] Meta developer app, WhatsApp Cloud API test number, recipient numbers registered, permanent access token
- [ ] STT benchmark on 10 Hindi voice notes from North Indian friends; pick the provider
- [ ] LLM API key; check structured-output support
- [ ] ngrok account with a reserved domain (stable webhook URL)
- [ ] Docker installed and images pulled on every laptop; DigitalOcean server checked as fallback
- [ ] Demo script written and timed (3 moments + 1 exception, under 5 minutes)
- [ ] Voice notes recorded as demo backups; a volunteer lined up to send one live
- [ ] Optional: Retell or Telnyx account for the P2 voice agent

## 15. Assumptions and open decisions

### Assumptions (change in Settings if wrong)

- Bigha conversion is seeded per district for the demo (Indore default 0.625 acre per bigha, labelled as configurable); the business must verify local factors.
- Work rates (acres per hour) per service are seeded estimates and shown as editable.
- Straw-reaper rate is not in the brief; seeded as configurable.
- Small tools are walk-in checkout by default, with optional reservation.
- Stuck time is non-billable unless a manager approves otherwise.
- Group rate is a percentage discount defined per farmer group.
- Operator pay is per verified hour; overtime after 8 hours a day.
- Working hours 07:00–19:00 IST; the after-hours voice agent (P2) covers the rest.

### Open decisions

- [ ] Team size and lane owners
- [ ] STT provider (after benchmark)
- [ ] LLM provider
- [ ] Retell vs Telnyx for the optional voice agent
- [ ] Staff dashboard Hindi toggle: P1 or cut
- [ ] Queue override reason list (draft: medical urgency, crop-loss risk, pre-agreed group slot, staff error)
- [ ] Whether overdue-service machines are warned or blocked by default

### Sources

- Makeaton problem statement: *Agri Equipment Rental Management System* (pp. 1–5)
- Earlier draft: *Dharti Agri Rentals PRD v1.0*
- [Soybean sowing advisory, MP Kharif 2025 (100 mm rain)](https://www.global-agriculture.com/seed-industry/high-yielding-soybean-varieties-recommended-for-kharif-2025-in-madhya-pradesh/)
- [MP stubble-burning penalty: Kisan Samman Nidhi and MSP suspended for a year](https://www.indiatvnews.com/madhya-pradesh/mp-farmers-found-burning-stubble-to-lose-kisan-samman-nidhi-aid-msp-access-for-a-year-minister-kailash-vijayvargiya-2025-04-30-987963)
- [GST Council schedule: renting of agro machinery nil-rated](https://gstcouncil.gov.in/sites/default/files/2024-02/schedule_of_gst_rates_for_services.pdf)
- [Government CHC Farm Machinery app (DNA India)](https://www.dnaindia.com/india/report-govt-launches-mobile-app-for-farmers-to-buy-rent-agricultural-machinery-2792106)
