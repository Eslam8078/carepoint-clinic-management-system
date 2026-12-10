# Appointment reminder emails: schedule and delivery

Carepoint sends two reminder emails for every confirmed appointment:

| Reminder | When it goes out | Field that marks it sent |
| --- | --- | --- |
| Day before | as soon as the visit is inside the next 24 hours | `reminderSentAt` |
| About an hour before | as soon as the visit is inside the next 60 minutes | `hourReminderSentAt` |

Both are sent by one job, `runDueReminders()` in `server/src/modules/reminders/reminder.service.ts`, reachable at:

```
GET|POST /api/v1/internal/reminders/run
Authorization: Bearer <CRON_SECRET>
```

The job is safe to call as often as you like: each appointment is marked as reminded in the same write that guards the send, so a second call never sends a duplicate. When email is not configured the job reports `skippedReason: "email_not_configured"` and marks nothing, so the reminders go out once email is set up.

## What it needs in production

1. **Email transport** (Vercel environment variables):
   - either `SMTP_URL`, or `SMTP_HOST` + `SMTP_USER` + `SMTP_PASS` (optionally `SMTP_PORT`, default 465)
   - `MAIL_FROM` with a real domain, e.g. `Carepoint <no-reply@yourclinic.com>`. A `.local`/`.invalid`/`.example` address is rejected on purpose, because mail from it is refused or spam-foldered by every provider.
   - `CRON_SECRET` (a long random string). Without it the endpoint answers 503 and never runs.
2. **A caller that hits the endpoint often enough.** The hour-before reminder only works if the job runs every 15-30 minutes.

## Scheduling on the free tier

Vercel's Hobby plan only allows one cron per day, so the repository keeps that daily call (`vercel.json`, 08:00 UTC) as a backstop and a free external scheduler does the frequent calls:

1. Create a free account at a scheduler such as cron-job.org (or any service that can send a custom header).
2. New cron job:
   - URL: `https://carepoint-api.vercel.app/api/v1/internal/reminders/run`
   - Schedule: every 15 minutes
   - Request method: `GET`
   - Enable the custom header `Authorization` with the value `Bearer <CRON_SECRET>` — the same value configured in Vercel.
3. Save, then run it once by hand and check the response. A working run returns JSON like:

```json
{ "data": { "due": 0, "sent": 0, "failed": 0, "dayBefore": { "due": 0, "sent": 0 }, "hourBefore": { "due": 0, "sent": 0 } } }
```

An unauthorized call returns 401, and a missing `CRON_SECRET` on the server returns 503. Both mean no reminder will be sent.

The scheduler stores the secret on its own servers. Use a value that is only used for this endpoint, and rotate it (change it in Vercel and in the scheduler) if the account is ever shared or compromised.

## Checking delivery

- `GET /api/v1/admin/manage/mail-test` (clinic admin) reports whether the server has a usable sender and whether the last send failed.
- Every appointment keeps `reminderChannel` and the two sent timestamps, so the record shows what went out and when.
