# SSE events

Endpoint: `GET /api/v1/stream?channels=<c>&channels=<c>&access_token=<jwt>`. Operators only receive `jobs`.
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
| request.drafted | inbox | request | ref, source, state | live (manual entry); phase 2 for WhatsApp |
| event.received | inbox | inbound_event | source, phone | phase 2 |
| request.verified | inbox | request | ref | phase 2 |
| callback.created | inbox | callback_task | phone, reason | phase 2 |
| job.started / job.completed / job.verified / job.disputed | jobs, board | job | booking_ref, state | phase 3 |
| invoice.posted / payment.recorded | jobs | invoice / payment | number / amount_paise | phase 3 |
| tool.checked_out / tool.returned / tool.overdue | tools | tool_checkout | tool_code, farmer_id | phase 3 |
| machine.breakdown / machine.released / service.due | fleet, board | resource | code | phase 3 |

Every event above is also written to `audit_event` (insert-only) with actor, before/after and reason.
