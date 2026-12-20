# Presentation Script: Dharti Agri Rentals (about 5 minutes spoken, plus live demo)

Speak slowly. Lines in *italics* are stage cues, not spoken.

---

## 1. Hook (20 sec)

"Good morning. Imagine it's June near Indore. A hundred millimetres of rain just fell, and every farmer in 40 villages needs a seed drill in the next 3 days. Dharti Agri Rentals has 8 tractors. Twenty phones are ringing. And the whole schedule lives in one diary.

What happens? Calls get forgotten. One tractor gets promised to two farmers. And months later, nobody agrees on what was owed."

## 2. Problem (40 sec)

"Dharti serves about 1,200 small farmers with 8 tractors, 5 seed drills, 2 combines, 2 straw reapers and 10 operators. Today they face five problems:

1. Requests come by calls, missed calls and WhatsApp voice notes, and get lost.
2. The schedule is in a diary, so machines get double-booked or sit idle.
3. Area and hours are written on paper, in bigha or acres, so bills get disputed.
4. Dues sit in a paper khata, chased after the mandi sale.
5. The owner can't tell which machine actually earns money."

## 3. Our idea (30 sec)

"Our product rests on one sentence:
**Farmers talk, the system structures, staff confirm, and the database guarantees.**

The farmer needs nothing but a phone. No app, no typing. They send a Hindi voice note or give a missed call. AI removes the typing. Humans keep the promises. And Postgres makes those promises impossible to break."

## 4. How it works (60 sec)

"Let me follow one request.

- A farmer sends: *'Mujhe kal seed drill chahiye, 12 bigha, soybean ke liye.'*
- We save it **before** any AI runs, so a failed AI step can never lose a request.
- Speech-to-text and an extractor turn it into structured JSON: machine, area, date, confidence.
- Bigha becomes acres using the official Indore district factor, never by the AI.
- One booking function reserves the tractor, the seed drill and the operator **together, in one transaction**.
- The farmer gets a fixed Hindi confirmation on WhatsApp with operator, time and estimated cost.

In the field, the operator's phone app records meter readings with photos, area, and any downtime, like an hour stuck in black soil. It even works offline. The farmer confirms the job with an OTP. The bill is generated only from that evidence. No hand-typed amounts."

## 5. Why you can trust it (40 sec)

"Three guarantees, enforced by the database, not by the screen:

1. **No double booking.** A Postgres exclusion constraint makes overlapping reservations impossible. We fire 20 bookings at 8 tractors at the same instant: 8 confirmed, 12 waitlisted in fair order, zero overlaps.
2. **No edited money.** The ledger and the audit log are append-only. A correction is a new reversal entry with who and why.
3. **AI drafts, humans decide.** The AI never prices, never books and never writes to farmers. Farmers only receive fixed Hindi templates.

And the queue is fair and visible. Any queue jump needs a reason, and the village can see the order on a public link with masked names."

## 6. Transition to demo (10 sec)

"Rather than tell you more, let me show you a full year at Dharti, from the monsoon to the wheat harvest."

*Run docs/DEMO_SCRIPT.md, scenes 1 to 6. Use one line per scene as you switch:*

| Scene | Say first |
|---|---|
| 1. Intake | "Before the monsoon, the phones start ringing. None of these requests will be lost." |
| 2. Capacity | "After the rain, twenty farmers chase eight tractors." |
| 3. Operator | "In the field, the tractor gets stuck in black soil for an hour. Watch the bill." |
| 4. Tools | "August, whitefly. Who has the sprayer, and who is late?" |
| 5. Breakdown | "March, wheat harvest. The combine belt snaps." |
| 6. Owner | "After the wheat is sold, the owner finally sees the numbers." |

## 7. Impact and close (40 sec)

"So what changes for Dharti?

- **Zero lost requests:** every call, missed call and voice note is tracked within seconds.
- **Zero double bookings,** guaranteed by the database.
- **Bills nobody argues with,** because every line traces to a photo, a meter reading and the farmer's OTP.
- **Visible economics:** income, cost, utilisation and dues per machine and per village, for today, this week and this season.

Under the hood: FastAPI, Postgres, a background worker, WhatsApp, and Gemini behind swappable adapters, backed by 64 automated acceptance tests.

For the farmer, it's just a voice note in Hindi. For the owner, it's a business they can finally see.

Thank you. We're happy to take questions."

---

## Likely questions (quick answers)

- **"What if the AI gets it wrong?"** "It only creates a draft with a confidence score. Staff confirm. Low confidence becomes a callback task."
- **"What if WhatsApp or the network fails?"** "Messages go to an outbox in the same transaction and the worker retries. The operator app queues steps offline and syncs later."
- **"Why not just a Google Sheet?"** "A sheet can't stop two people booking the same tractor at the same second. Our database constraint can."
- **"What's not built yet?"** Be honest: name it, show the API in Swagger if it exists, and give the next step (for example the diesel log).
- **"Does it scale beyond one centre?"** "The design is per-centre today by choice. Resources and reservations are generic, so adding centres is a data change, not a redesign."
