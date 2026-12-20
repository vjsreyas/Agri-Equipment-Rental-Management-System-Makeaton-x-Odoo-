# Farmer feedback

## What exists
- Table `feedback` (migration 0008): farmer, phone, booking, job, service_code, village, channel (whatsapp_text|whatsapp_voice|call|walk_in), origin (auto|manual), state (requested|received), rating 1-5, text, transcript, media_key, sentiment, tags[], summary, timestamps.
- Auto request: when a job becomes VERIFIED (OTP/tap confirm or dispute resolution) a delayed queue job `feedback_request` is enqueued (setting `feedback_delay_minutes`, default 120, one per job). The worker creates a `requested` row and queues the fixed Hindi/English `feedback_request` WhatsApp template.
- Inbound capture: in `intake/conversation.handle`, if the phone has an open `requested` row (<= 7 days) and no other dialogue is open, the message (text, or voice already transcribed by the STT path, media kept) is the answer. A leading 1-5 is the rating, the AI feedback analyzer (`ai.get_feedback_analyzer`, schema validated, keyword fallback) gives sentiment, tags and summary, and the fixed `feedback_thanks` reply is sent. No open request means behaviour is unchanged.
- Manual entry for calls and walk-ins, list with filters, insights with deterministic focus areas.

## Endpoints (owner, manager)
- `GET /api/v1/feedback` (filters q, sentiment, channel, origin, state, service_code, village_id, rating, date_from, date_to, cursor)
- `POST /api/v1/feedback` manual entry, `PATCH /api/v1/feedback/{id}` fix tags/sentiment/summary
- `POST /api/v1/feedback/request` re-send the WhatsApp request for a booking
- `GET /api/v1/feedback/insights?range=today|week|season|custom&from&to`

## Frontend
`FeedbackScreen` with Responses, Insights (focus cards, CSS bars) and Add feedback tabs. Strings in `i18n/dictFb.ts`.

## Not done
- Route/nav wiring is the lead's. A booking request sent while a feedback request is open is treated as feedback.
- No custom date pickers or Drawer/Modal form, no trend charts beyond bars, no dedicated test for dispute-triggered requests.
