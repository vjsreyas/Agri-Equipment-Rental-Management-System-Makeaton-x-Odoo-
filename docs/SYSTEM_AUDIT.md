# System Audit: Dharti Agri Rentals vs Problem Statement

- **Source of truth:** `Agri_Equipment_Rental_Management_System.pdf` (problem statement)
- **Audited:** backend (`backend/app`, migrations 0001-0006), frontend (`frontend/src`), docs, tests. Commit `a2cf139`, 2026-12-20.
- **How:** I read the code for every requirement. I checked each UI screen against the API it uses, ran the backend test suite and typechecked the frontend.

Legend: ✅ Met · 🟡 Partly met (has a gap) · ❌ Missing or broken

---

## 1. Executive summary

| | Count |
|---|---|
| Requirements traced from the problem statement | 53 |
| ✅ Met | 33 |
| 🟡 Partly met | 16 |
| ❌ Missing or broken | 4 (I3 phone-call entry, I4 sarpanch group booking, F3 finished-field photo, F7 diesel) |

The backend is strong. Booking uses one atomic path. A database `EXCLUDE` constraint stops double booking. The ledger can only be added to, never edited. Farmer messages are fixed Hindi templates. Bills are built from what the operator recorded. Tool deposits are handled, and so are breakdowns, EMIs, subsidy claims and owner analytics.

The biggest gaps:

1. **❌ Diesel tracking was removed.** The problem statement asks that *"every diesel fill should be noted against the machine and the job."* Migration `0003_retire_fuel_and_unused_objects.py` drops `fuel_entry` and `fuel_allocation`. The API, the operator app and the analytics no longer have any fuel data. Running cost per machine therefore leaves out diesel, which is a tractor's main running cost.
2. **❌ Phone-call and sarpanch group bookings cannot be entered in the UI.** `POST /requests` (manual entry and group requests with `children`) exists in the backend, but no screen calls it. The callback panel only lets staff write an outcome note. There is also no API to create or manage farmer groups (`FarmerGroup` rows exist only in the seed data), so the agreed group rate can only be applied to that seeded group.
3. **🟡 Tap+photo farmer confirmation is broken (defect D1, OTP still works).** The operator app uploads the photo as `field_photo` (`OpApp.tsx:255`). The backend accepts only `farmer_photo` (`jobs/service.py:248`), so `media.require` rejects the key. The draft stays stuck in the operator's offline queue. No test covers the success path.
4. **❌ The operator app does not take a photo of the finished field.** The `area` step (`OpApp.tsx:231-240`) has no photo input, and the backend treats the photo as optional.
5. **🟡 Some WhatsApp messages promise actions the system does not handle.** The `confirmed` template says "send 1 to cancel" and `straw_reaper_offer` says "send 1 to book". `conversation.handle` only handles the `ask_details` and `pick_slot` steps, so a reply of "1" becomes a new or merged draft request and nothing gets cancelled or booked.
6. **🟡 Small tools: late days are charged twice.** Rent is charged for every day out (`rental_days`, which already includes the late days), and then each late day is charged again on a separate line (`tools/service.py:53-57,155-161`). The test AT-16 locks this in: 5 rental days (₹1,500) plus 3 late days (₹900), so the 3 late days are billed twice. The statement asks for late days to be charged "on their own", meaning as a separate line, not as a second charge.

---

## 2. Requirement-by-requirement traceability

### 2.1 Company context and pricing

| # | Requirement | Status | Evidence / gap |
|---|---|---|---|
| C1 | Fleet: 8 tractors, 5 seed drills, 2 combines, 2 straw reapers, small tools, 10 operators, 40 villages | ✅ | `seed.py` creates exactly this (plus 3 rotavators, 10 sprayers, 4 pumps). |
| C2 | Rates: Rotavator ₹1,000/h, Seed drill ₹900/acre, Combine ₹2,000/acre, Small tools ₹300/day | ✅ | `seed.py` `RATES` and `SERVICES` billing units, stored in a seasonal `tariff` table. Each booking keeps a snapshot of its quote. |
| C3 | Seed drill and rotavator are pulled by our tractor, with an operator | ✅ | `service.bundle` reserves tractor + implement + operator together, checked against `Compatibility` and `OperatorAuth`. |
| C4 | Small tools go home against a deposit | ✅ | `tools/service.checkout` posts the deposit to the `deposit` ledger account. It is never counted as revenue. |
| C5 | The schedule must not live in a diary only the manager can read | ✅ | Resource board (`GET /board`, `BoardScreen`) is visible to manager, owner and mechanic. |
| C6 | Add or edit machines, tools and operators as the business grows | 🟡 | **No API for this.** Resources, service plans and wage rules come only from the seed. `POST /users` needs an existing operator `resource_id`, so an 11th operator or a 9th tractor cannot be added from the app. |

### 2.2 Calls before the monsoon (intake)

| # | Requirement | Status | Evidence / gap |
|---|---|---|---|
| I1 | Requests from WhatsApp voice notes | ✅ | Signed webhook, then `inbound_event`, then worker, MinIO, speech-to-text, schema-checked LLM extraction (`intake/service.py`). |
| I2 | Requests from missed calls, none lost | ✅ | `ingest_missed_call` creates a callback task and sends the Hindi "we will call back" message. Unique provider ids remove duplicates. The P0 build uses a simulate button. |
| I3 | Requests from phone calls (staff enter them) | ❌ | `POST /requests` exists but **no frontend screen uses it**. Staff cannot turn a phone call or a finished callback into a booking. |
| I4 | Sarpanch books for 20 families at once | ❌ | The backend can create a parent request with `children`, but there is no UI and no API to create a farmer group. WhatsApp extraction sets `group_size=None`. |
| I5 | Capture who, village, field, size, crop and date | 🟡 | Who, village, area and date are captured. **Crop is never captured on WhatsApp** (`draft_request` sets `crop = None`, and crop is not a required field). |
| I6 | No request is lost | ✅ | Unhandled, failed and throttled events show in the inbox. Failed outbox messages raise a callback. Failed jobs show at `/system/jobs`. |
| I7 | Every booking confirmed by a simple Hindi message | ✅ | `_notify_slot` sends the `confirmed` template from `notify/templates.py`. The LLM never writes text sent to farmers. |
| I8 | Bigha size depends on district; save each field once in acres | ✅ | `district_land_unit` factors (Indore 0.625 and others). Field edits create a new version row. |
| I9 | A returning farmer never repeats field details | 🟡 | This works only if a field is already saved. A field or area given over WhatsApp is **not saved as a `Field`** (it goes into notes). A farmer with more than one field is asked for the area again. |

### 2.3 After the 100 mm rain (scheduling)

| # | Requirement | Status | Evidence / gap |
|---|---|---|---|
| S1 | See at a glance which machine and operator is free, and when | ✅ | The board shows tractors, implements and operators with job, travel, leave and maintenance blocks. |
| S2 | Include driving time between villages | ✅ | Haversine distance × road factor ÷ average speed gives outbound and return travel reservations. Back-to-back jobs start from the previous site. (A maps API is a P2 stub.) |
| S3 | Fair order that everyone can see | ✅ | The waitlist is ordered by receipt time (`queue_rank`). The public masked queue page `/p/queue/:token` is live in surge mode, and farmers get their position by WhatsApp. |
| S4 | Stop the sarpanch's cousin jumping the queue | 🟡 | Backend: an override needs a reason code and a note, and both are written to the audit log. **There is no UI for overrides** (`/queue/override` is unused), so an allowed exception cannot be made from the app. |
| S5 | Farmer groups get their agreed rate | 🟡 | The quote and invoice apply `group_discount_pct`. Without a group API or UI (see I4), this only works for the seeded group. |
| S6 | Rain changes plans every day | 🟡 | Rescheduling by dragging on the board works and needs a reason plus the farmer's agreement. **Weather holds (`/weather-holds`, approve) have no UI.** |
| S7 | One machine never promised to two farmers | ✅ | `EXCLUDE USING gist` on reservations, a single `confirm_booking` path, and retry with a savepoint per attempt. Tested in AT-06 and the WhatsApp no-double-booking test. |
| S8 | Operators who went home to sow their own fields | ✅ | `POST /operators/{id}/leave` blocks the operator, re-assigns their bookings or flags them. Available on the board. |

### 2.4 Stuck in the black soil (field operations)

| # | Requirement | Status | Evidence / gap |
|---|---|---|---|
| F1 | Operator records start and end hour-meter readings on the phone | ✅ | The operator app needs both the reading and a meter photo. End must be greater than start. Works offline with `client_key` sync. |
| F2 | Area covered | ✅ | The `area` event converts the unit through the district factor. |
| F3 | Photo of the finished field | ❌ | No photo input in the operator app's area step. The backend accepts it but does not require it. |
| F4 | Farmer confirms on the screen | 🟡 | OTP by WhatsApp works. **Tap+photo is broken** (`field_photo` vs `farmer_photo`). Refusal opens a dispute. |
| F5 | Bill follows from what was recorded | ✅ | `job_lines`: meter hours minus approved non-billable downtime, or acres done, at the snapshot rate. |
| F6 | Stuck hour that nobody wants to pay for | ✅ | Downtime is logged with a reason. The manager approves it as billable or not, and disputes can settle hours. |
| F7 | Every diesel fill noted against the machine and the job | ❌ | **Removed** in migration 0003 and CHANGELOG-API "Database revision". No fuel data anywhere. |

### 2.5 Whitefly in August (small tools)

| # | Requirement | Status | Evidence / gap |
|---|---|---|---|
| T1 | Check every tool out and back in, noting condition each time | ✅ | `condition_out` and `condition_in`, with optional photos. |
| T2 | Late days charged on their own line | 🟡 | There is a separate `late_days` line, **but those days are also inside `tool_rent`**, so they are charged twice (see summary item 6). |
| T3 | Damage taken from the ₹1,000 deposit, the rest returned without argument | ✅ | Agreed damage is taken from the deposit and the rest refunded (AT-16: ₹750). Damage the farmer does not agree to opens a dispute and the deposit is held. The deposit amount is typed in at checkout and is not enforced from the tariff (minor). |
| T4 | Always know which tool is with which farmer, and who is late | ✅ | Tools grid, summary tiles and custody screen. A daily scan sends a reminder and raises a callback after 3 days. |

### 2.6 The wheat harvest in March (maintenance)

| # | Requirement | Status | Evidence / gap |
|---|---|---|---|
| M1 | Service on time by engine hours | ✅ | `ServicePlan` hour and day bands, a daily scan, a warning at booking, and an optional `block` policy. Engine hours update from the verified meter-end reading. |
| M2 | Stock spare parts before the season | ✅ | Parts stock, reorder level, parts used on tickets, and a pre-season shortfall report. |
| M3 | A breakdown reaches the mechanic at once | 🟡 | A ticket is opened, the machine is blocked and a server event updates the fleet screen. **There is no active alert** (no WhatsApp, push or toast) to the mechanic. They only see it if the dashboard is open. |
| M4 | Waiting farmers are told | ✅ | Affected bookings are listed with alternatives. A Hindi delay notice goes out after staff approve it (AT-18). |
| M5 | Every harvest followed by a straw reaper booking | 🟡 | After a combine job is verified, a ready straw-reaper request is drafted and a Hindi offer is sent. The offer says **"send 1 to book", but that reply is not handled.** Staff must book it from the inbox. |
| M6 | Service plans editable | 🟡 | No API to create or edit a `ServicePlan`. Plans come only from the seed. |

### 2.7 The owner, after the wheat is sold (money and analytics)

| # | Requirement | Status | Evidence / gap |
|---|---|---|---|
| O1 | Which machines made money and which sat idle | 🟡 | `/analytics/fleet` covers **tractors and combines only**. Seed drills, rotavators and straw reapers have no economics or idle figures, and their revenue is booked against the tractor. The fleet card's `hours_this_season` is always 0 for implements. |
| O2 | Who still owes us | ✅ | Khata with ageing, statements, and dues by village. |
| O3 | Cash, UPI, or pay after the mandi sale | ✅ | Payment method is cash or UPI (UPI needs a reference). Invoice `payment_terms=after_mandi` with `due_on`. The farmer's "cash to operator" choice is recorded. |
| O4 | Tractor loan EMIs tracked | 🟡 | `/loans` with next due date and overdue flag, shown per machine. **The UI cannot add a loan** (only `PATCH` to mark one paid). |
| O5 | One clear bill with each job, acre and hour; reminders until paid | ✅ | Hindi/English bill page and PDF, UPI QR, consolidated farmer bill link. Dues reminder on the due date, then weekly. Each line shows quantity in its billing unit only (acres or hours, not both). |
| O6 | No GST on machine hire | ✅ | `tax_rate_pct = 0`, and the bill says "कोई GST लागू नहीं". |
| O7 | Operators paid for their hours | 🟡 | `/payroll` works out hours and overtime from verified jobs. It is a **report only**: there is no record of payouts (`pay_period_line` was dropped in 0003) and no UI to edit wage rules. Fleet analytics calculates wages differently (per-hour only, every job) from payroll (per-day, overtime, verified jobs only). |
| O8 | Track the 40% subsidy claim for the new harvester | 🟡 | The workflow runs Draft → Submitted → Approved/Rejected → Disbursed, needs documents to submit and is never assumed approved. **The UI cannot create a claim**, only move a seeded one forward. The seeded claim is `submitted` with `docs=[]`, which breaks its own rule. |
| O9 | Today, this week and this season views | ✅ | `range=today|week|season|custom`. |
| O10 | Income and running cost per machine | 🟡 | Revenue, wages, maintenance and approved expenses are shown. **Diesel is missing** (F7), so running cost is understated. |
| O11 | How busy each machine is | ✅ | Utilisation % with its denominator shown (tractors and combines only, see O1). |
| O12 | Money owed by village | ✅ | `by_village` in collections, plus CSV. |
| O13 | Share these numbers when needed | ✅ | `POST /share` creates a signed read-only snapshot link and sends it to the owner's WhatsApp. CSV exports. |

---

## 3. Defects found (behaviour that is wrong today)

| ID | Severity | Where | Problem | Suggested fix |
|---|---|---|---|---|
| D1 | High | `frontend/src/screens/op/OpApp.tsx:255` and `backend/app/jobs/service.py:248` | Tap+photo is uploaded as `field_photo`, the backend requires `farmer_photo`, so the confirmation is always rejected | Upload with the `farmer_photo` purpose. Add a test for the tap+photo success path. |
| D2 | High | `backend/app/intake/conversation.py` and `notify/templates.py` | "send 1 to cancel" and "send 1 to book" are never handled. The reply becomes a stray draft request | Store a `confirmed` / `straw_offer` conversation step and handle a reply of `1`, or remove the promise from the templates. |
| D3 | Medium | `backend/app/tools/service.py:53-57,155-161` | Late days are counted in both `tool_rent` and `late_days` | Charge rent up to the due date and late days after it, then update AT-16. |
| D4 | Medium | Analytics `MACHINE_KINDS`, maintenance `fleet()` hours query | Implements are excluded from economics and utilisation | Include implement reservations and jobs, and give revenue to implement plus tractor. |
| D5 | Low | `analytics/service.py:106` vs `billing/finance.py:payroll` | Wage cost calculated two different ways | Use one function for both. |
| D6 | Low | `seed.py` subsidy claim | `submitted` with no documents | Seed a document or use the `draft` state. |

## 4. Test and build status

- Backend `pytest`: **62 passed, 2 failed** out of 64.
  - `test_at02_same_webhook_twice`: expects 2 outbox messages but gets 1. The test is out of date after commit `a2cf139` ("one clear reply per outcome, no stale ack"). Update the test.
  - `test_at06_twenty_concurrent_on_eight_tractors`: fails in the full run and **passes on its own**, so it is flaky under concurrency or time of day. Worth looking into, because AT-06 is the main proof that double booking cannot happen.
- Frontend `npm run typecheck`: clean.

## 5. Recommended priority

1. **Bring back diesel logging** (F7, O10). Add a fuel fill to the operator app with machine, job, litres, amount and receipt photo. Include it in running cost, with a flag for unusual use. This is the only scene that is missing entirely.
2. **Add a "New request" form in the Inbox**, with a group mode (sarpanch plus families), and a farmer-group API and screen (I3, I4, S5). Let staff create a request straight from a callback.
3. **Fix D1** (tap+photo) and **add the finished-field photo** to the area step (F3, F4).
4. **Fix D2** (reply "1" to cancel or book) so farmer messages tell the truth.
5. **Fix D3** (late days charged twice).
6. Add UI for **weather holds, queue override, add loan, create subsidy claim** (backend already done).
7. Add **implement-level analytics** (D4) and an **active breakdown alert** to the mechanic (WhatsApp template or browser notification).
8. Add **master-data management**: machines, tools, operators, service plans, wage rules.
9. Save the WhatsApp **crop** and the **field** given on first contact as a `Field`, so returning farmers are never asked again.
