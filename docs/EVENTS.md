# SSE events

Request a 60-second ticket with authenticated `POST /api/v1/auth/stream-ticket`, then open
`GET /api/v1/stream?channels=<c>&channels=<c>&ticket=<ticket>`. Request a fresh ticket on reconnect.
Clients that can send an Authorization header can authenticate with a bearer access token instead. Operators only receive `jobs`.
Wire format: `event: <channel>` + `data: {"channel","type","entity","id","data"}`. Keepalive comment every 15 s; `retry: 3000`.
Events are hints – refetch the entity. `data` keys listed are always present.

| type | channels | entity | data | status |
|---|---|---|---|---|
| booking.confirmed | board, queue, jobs | booking | ref, state, start, resources[] (codes) | live |
| booking.rescheduled | board, queue, jobs | booking | ref, state, start, resources[] | live |
| booking.reassigned | board, queue, jobs | booking | ref, state, start, resources[] | live |
| booking.waitlisted | queue, board | booking | ref | live |
| booking.cancelled / booking.interrupted / booking.dispatched / booking.closed | board, queue, jobs | booking | ref, state | live |
| booking.attention | board | booking | ref, reason | live |
| operator.leave | board | resource | code, start, end, kind | live |
| queue.overridden | queue | booking | ref, from_position, to_position, reason_code | live |
| surge.toggled | queue, board | setting | enabled, trigger_note, toggled_at, toggled_by | live |
| request.drafted | inbox | request | ref, source, state | live (manual entry, WhatsApp text/voice) |
| event.received | inbox | inbound_event | source, phone | live (WhatsApp, missed call) |
| request.verified | inbox | request | ref, state | live (PATCH with mark_verified) |
| request.updated / request.rejected / request.merged / request.clarification_requested | inbox | request | ref, state (+ into, field) | live |
| callback.created | inbox | callback_task | phone, reason | live |
| callback.done / callback.reopened | inbox | callback_task | phone | live |
| job.started / job.completed / job.verified / job.disputed | jobs, board | job | booking_ref, state | live |
| invoice.posted / payment.recorded | jobs | invoice / payment | number / amount_paise | live |
| tool.checked_out / tool.returned / tool.overdue | tools | tool_checkout | tool_code, farmer_id | live |
| machine.breakdown / machine.released / service.due | fleet, board | resource | code | live |
| weather_hold.created / weather_hold.approved | board | weather_hold | on_date, affected | live |
| ledger.reversed / ledger.writeoff | jobs | ledger_entry / farmer | count / amount_paise | live |
| payment.cash_promised | jobs | farmer | farmer, amount_paise | live |

Every event above is also written to `audit_event` (insert-only) with actor, before/after and reason.
