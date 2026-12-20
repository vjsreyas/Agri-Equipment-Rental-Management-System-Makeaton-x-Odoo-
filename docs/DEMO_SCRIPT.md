# Live Demo Script: "A Year at Dharti" (about 15 minutes)

The demo follows the problem statement's own storyline: 6 scenes, in order. In every scene, first say the farmer's or owner's problem in one line, then show it solved on screen.

---

## 0. Setup (do this 30 minutes before the demo)

```bash
make up PROFILE=dev        # db, minio, api, worker, ngrok (public URL used for bill and queue links)
make seed                  # 200 farmers, 40 villages, real fleet, season history, live bookings
cd frontend && npm start   # http://localhost:5173
```

**Screens to arrange:**

| Window | What | Login |
|---|---|---|
| Laptop tab 1 | Staff app `localhost:5173` | `manager@dharti.local` / `manager123` |
| Laptop tab 2 | Staff app in a private window | `owner@dharti.local` / `owner123` |
| Laptop tab 3 | Swagger `localhost:8000/docs` (for features with no screen yet) | Authorize with the manager token |
| Phone A (shown to the room) | Operator PWA `<ngrok-url>/op` | `+919000000101`, PIN `1234` |
| Phone B | Your WhatsApp (one of the 5 registered test numbers) | acts as the farmer |

**Checklist:**
- `AI_MODE=live` with the Gemini key in `.env`. Send one test voice note the night before, and wait for the reply.
- Check the WhatsApp webhook URL in Meta points at the current ngrok URL.
- Save Phone B's number as a farmer (Farmers → add) with a village and a field, so the "returning farmer" path works. Keep a *second* number unregistered to show first-contact onboarding.
- Photos for meter, field and farmer: use the phone camera live.
- **Backup:** record a screen video of the full run the night before. If Wi-Fi or WhatsApp fails, play the video for that scene and carry on live.

---

## Scene 1: Calls before the monsoon (intake), about 3 minutes

**Say:** "Requests come by calls, missed calls and voice notes, and they get forgotten. Here, none are lost."

1. **Voice note.** From Phone B, send a Hindi voice note: *"Mujhe kal seed drill chahiye, 12 bigha, soybean ke liye"* ("I need a seed drill tomorrow, 12 bigha, for soybean").
   - On the laptop, open **Inbox → All** and expand the farmer’s phone number. The review panel opens the latest request with machine, location, date, time, the summary and the voice transcript. Use **Open Chat** to see the full conversation.
   - **Bigha to acres** uses the Indore factor (0.625), so 12 bigha is 7.5 acres, saved once.
   - With a recognised service-area village and the field size, the booking happens automatically if capacity is available. Phone B receives the **Hindi confirmation** with operator, time, estimated cost and a booking link.
2. **Fully booked day.** Send another request for a busy day. The farmer gets **numbered slot options**, replies `2`, and is booked. Say: "No typing skill needed."
3. **First-time farmer.** From the unregistered number, send "tractor chahiye" ("I need a tractor"). The system asks for name, village, field and machine in **one** Hindi message.
4. **Missed call.** Inbox → **Simulate missed call**. A callback task appears, and the farmer gets the Hindi message "we will call you back".
5. **Chats** screen: the full WhatsApp thread, with the voice note player and the transcript under it.
6. **Phone call and sarpanch group (Swagger).** `POST /requests` with `source: "phone_entry"` and `children: [...]` for 3 families, with `group_id` set to the Rampur sarpanch group. Show that the children appear in the inbox and the **10% group rate** appears in the quote. *(Say honestly: "the staff form for this is next on our list; the API is ready.")*

**Points covered:** no request lost, who, village, field, size, date, Hindi confirmation, acres via district factor, returning farmer, group booking.

---

## Scene 2: After the 100 mm rain (capacity and fairness), about 3 minutes

**Say:** "Twenty bookings chase 8 tractors. One machine must never go to two farmers."

1. **Board:** tractors, seed drills and operators in one view, with **travel blocks** (drive time between villages) shown before and after each job.
2. **Queue → turn on "Sowing window open" (surge).** Every waitlisted farmer receives their queue position on WhatsApp. Open the **public queue link** (masked names) on a phone and say: "the whole village can see the order."
3. **No double booking.** Run the concurrency test live:
   ```bash
   docker compose run --rm -T api pytest -q tests/test_scheduling.py::test_at06_twenty_concurrent_on_eight_tractors
   ```
   20 bookings fire at once against 8 tractors: 8 are confirmed, 12 waitlisted in receipt order, and 0 overlap. Explain the Postgres `EXCLUDE` constraint in one sentence.
4. **Queue jump (Swagger).** `POST /queue/override` without a reason is rejected with `REASON_REQUIRED`. With a reason code and a note it succeeds, and the queue then shows a badge saying who moved whom and why.
5. **Operator went home to sow.** Board → operator → **Leave**. Their bookings are re-assigned to another operator automatically, or flagged.
6. **Rain changes plans.** Drag a booking on the board to a new time. The app asks for a reason and the farmer's agreement, and the farmer gets a "new time" message in Hindi. Optionally, use Swagger `POST /weather-holds` then `/approve` to hold a whole village for a day.

**Points covered:** free machine and operator at a glance, travel time, fair visible order, group rate, rain, no double promise.

---

## Scene 3: Stuck in the black soil (operator phone), about 3 minutes

**Say:** "The farmer says 12 bigha, the operator says 3 acres, and the tractor was stuck for an hour."

On **Phone A** (operator PWA), open today's job:
1. **Start travel.** The farmer gets "operator on the way" on WhatsApp.
2. **Arrive**, then **meter start**: type the hour-meter reading and take a photo.
3. **Downtime:** "stuck in mud", 60 minutes.
4. **Meter end**, with a photo. **Area:** 3 acres, plus a photo of the finished field.
5. **End work**, then **Send OTP**. Phone B receives a 4-digit code. Type it in to confirm the job. *(Also show "Refuse", which opens a dispute.)*
6. **Offline:** turn on airplane mode before a step. The step is queued and syncs when you turn the network back on.
7. On the laptop, open **Jobs → this job card** for evidence photos, the timeline and downtime. As owner, mark the downtime **non-billable**, then create the invoice for the verified job. The invoice uses the approved billable hours (for example, 5 h − 1 h = 4 h × ₹1,000 = ₹4,000).
8. Phone B receives the **bill link**. Open it: Hindi bill, "no GST", UPI QR, "pay cash to operator", PDF.
9. On the same job card, click **Request WhatsApp feedback**. Once Phone B receives the request, reply with a Hindi voice note starting with a rating, for example, *"4, kaam achha tha, lekin operator der se aaya."* Open **Feedback → Responses** to play the recording and show the transcript, then open **Insights** to show the issues reported. Use **Add feedback** to record a phone call.

**Points covered:** meter readings, area, photo, farmer confirms on screen, bill follows from the record, stuck hour.
**Diesel:** say "the diesel log is being reinstated" (see the audit), or skip it.

---

## Scene 4: Whitefly in August (small tools), about 1.5 minutes

1. **Tools** screen: tiles for out, due today and overdue. The seed data has one sprayer 3 days overdue, so you can show **which tool is with which farmer and who is late**.
2. **Check out** a sprayer: farmer, ₹1,000 deposit, condition "good", photo.
3. **Check in** the overdue one: condition "damaged", ₹250 damage agreed. The result shows late days as **a separate line**, ₹250 taken from the deposit, and **₹750 refunded**.
4. Say: "Overdue tools get a daily WhatsApp reminder, and after 3 days a callback task for staff."

---

## Scene 5: The wheat harvest in March (breakdown), about 2 minutes

1. **Fleet** screen: CH-01 shows **service overdue by about 80 engine hours** (red). Book a combine and point out the overdue warning.
2. **Parts:** the harvester belt is below its reorder level. Open the **pre-season report** (parts needed vs in stock).
3. On Phone A, tap **Breakdown** on a combine job: "belt snapped", with a photo.
4. On the laptop, log in as mechanic or manager. The **Fleet / Today** screen shows CH-01 as down, and the ticket lists the **affected farmers with alternative slots**. Click **Notify farmers**, and they receive the Hindi delay message.
5. **Straw reaper:** verify a combine job. The farmer automatically gets the Hindi message about stubble burning, Kisan Samman Nidhi and MSP, with a straw reaper date, and a ready straw-reaper request appears in the Inbox.

---

## Scene 6: The owner, after the wheat is sold, about 2.5 minutes

Switch to the **owner** tab.
1. **Analytics → Fleet:** income, running cost (wages, maintenance, other) and contribution **per machine**, utilisation % with how it is calculated, idle days, and EMI. Toggle **today / week / season**.
2. **Collections:** earned vs collected, ageing buckets, **money owed by village**.
3. **Khata:** select a farmer with "pay after mandi" terms. In **Record payment**, select an outstanding bill and enter the UPI amount and reference. The farmer gets a Hindi receipt. Open **Reminders** for the dues reminder log.
4. **Season** tab: EMIs (next due date, overdue) and the **40% subsidy claim** workflow (move it a step forward).
5. **Payroll:** each operator's hours, overtime and amount for the period.
6. **Share:** a snapshot link is sent to the owner's WhatsApp. Open it on a phone: read-only, no login. Then click **CSV export**.

---

## Closing slide (30 seconds)

Trust points to say out loud:
- One booking path plus a database constraint, so no double booking.
- An add-only ledger: corrections are new reversal entries, never edits.
- The AI only fills in drafts. It never sets prices, books machines or messages farmers itself; farmers get only fixed Hindi templates.
- 64 automated acceptance tests, mapped to these scenes.

---

## Fix before demo day (from `docs/SYSTEM_AUDIT.md`)

| Must | Why it shows in the demo |
|---|---|
| ~~D1: tap+photo confirm~~ | **Fixed** (`OpApp.tsx` now uploads `farmer_photo`). |
| Reply "1" after a confirmation or straw reaper offer | The message promises it. Don't send "1" on stage until this is fixed. |
| Late days charged twice | An evaluator may add up the tool bill. Fix it, or don't dwell on the totals. |
| ~~Field photo in the area step~~ | **Fixed**: the area step now requires a finished-field photo. |
| "New request" form in Inbox | Makes the phone-call and sarpanch scene work without Swagger. |
| Diesel log | The only part of a scene that is missing. If there is no time, say it openly as the next step. |

**If you are asked about a gap:** say what is built, show the API in Swagger, and name the next step. Evaluators respond better to that than to a gap they find themselves.
