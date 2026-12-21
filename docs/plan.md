# CAPR v1

## Application

One Debian 13 DigitalOcean Droplet (`ams3`, `s-1vcpu-512mb-10gb`) runs PocketBase, Mosquitto, Caddy, and a .NET console worker. PocketBase is the database and auth service; no AWS, ASP.NET, Docker, or desktop client. `sincap.dev` serves the static login and dashboard, `dev.sincap.dev` exposes the PocketBase backend and admin UI, `mqtt.sincap.dev` serves raw MQTT over TLS with a shared mock-sensor publisher and a read-only worker, and `sms.sincap.dev` exposes the SMS queue and status API. The MQTT record is DNS-only. Serve a simple responsive dashboard styled after the reference homework: warm off-white, serif type, thin rose borders, and plain forms.

- Engineers create teachers, classrooms, devices, and schedules. Engineers and teachers create student accounts and manage enrollments; teachers enroll students in their own classes. Account creation and enrollment must be authorized on the server, and user-editable fields cannot grant roles.
- A class is scoped to a teacher and name. Recurring slots and enrollments reference the same class. Schedules use `Europe/Istanbul`, with 26 twenty-minute slots from 08:30 to 17:10; classes need not occur every day. Allow later assignment via the API. A teacher's assigned room is separate from scheduled classrooms.
- Students see only the active enrolled classroom's rolling 10-minute average clipped to the start of class. Enforce that in the backend at request time and clear the view at class end. Teachers see current/latest readings and averages for their rooms and classes. Store readings in UTC and keep them until manually deleted.
- Teachers and engineers can create CO₂ and temperature alerts and receive their own alerts by SMS, email, or both. Saving waits for a fresh reading. At or above the threshold, send once and latch; re-arm only strictly below threshold minus 75 ppm (CO₂) or 3 °C (temperature). Persist the latch and notification jobs atomically so reprocessing a reading or restarting doesn't send twice. Reuse the Cloudflare email adapter.

## Application integration

1. The console worker reuses MQTTnet and `HttpClient`, without a separate HTTP listener. The worker has a limited PocketBase identity. Classroom and device GUIDs in MQTT topics are resolved to PocketBase record IDs.
2. Versioned PocketBase migrations define users, classes, slots, enrollments, rooms, devices, readings, alarms, and notification jobs. PocketBase routes authorize school operations, manage alarm settings, and expose only the permitted classroom view. If a student has overlapping active slots, their dashboard shows no classroom until the timetable is corrected.
3. The .NET worker uses `AlarmRule.IsTriggered` and applies the alarm hysteresis. A PocketBase transaction checks rule revisions and records the reading, latch changes, and notification jobs together. The device/message identity makes retries idempotent. A separate mode of the same worker dispatches stored notifications through Cloudflare email or the existing SMS queue.

## SMS and operations

The separate Luckfox daemon uses QMI for LTE and a separate AT port on the same Quectel modem and SIM. It connects outbound with `tokio`, `tokio-serial`, and `reqwest`/rustls on static ARMv7 hard-float musl. Use authenticated PocketBase SSE, `/pending` for reconciliation, `/claim` for atomic claims, `/status` for idempotent status reports, and a bounded persistent spool. Restrict `/send` to authorized application callers and enforce rate limits and quotas server-side. SMS is outbound-only and SMS OTP is deferred. Treat modem acceptance as submitted, delivery reports as delivered, and uncertain submissions as unknown without automatic retries. Document BusyBox restart, AT and QMI device paths, APN, TLS trust, time, and persistent storage; firmware work stays separate.

Engineers configure each recipient's gateway and E.164 number in CAPR. New SMS jobs retain their destination when queued. CAPR enqueues text through `/send`; the gateway subscribes to a PocketBase custom realtime topic scoped to its device identity. SSE events are only wake-ups. The gateway reconciles at startup, after subscribing, and periodically, so a missed event does not lose a queued message. Dispatch is independent of the sensor MQTT broker. Start with one SMS segment and modem submission status; add carrier delivery-report correlation after verifying how the EC21 reports delivery on the deployed SIM.

## Notes about Digital Ocean
`Scripts/droplet.py` provisions the Droplet and updates the four dedicated Cloudflare host records. It supports start, stop, local backup, restore onto a new Droplet, and deletion. Archive PocketBase data into `./backup_pocketbase/` relative to the invocation directory, with timestamps and no overwrites. Require a verified local archive before deletion. On restore, reconcile in-flight SMS before enabling dispatch. Powering off preserves the Droplet and continues billing; deletion ends Droplet billing.
