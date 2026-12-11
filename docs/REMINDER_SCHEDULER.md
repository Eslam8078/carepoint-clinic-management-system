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

Vercel's legacy Cron Jobs only allow one run per day on Hobby, which is not enough for the hour-before reminder. Vercel **Schedules** (the beta that replaces Cron Jobs) does run every 15 minutes on Hobby, so the repository declares the frequent call in `server/vercel.json`:

```json
"schedules": {
  "appointment-reminders": {
    "schedule": "*/15 * * * *",
    "path": "/api/v1/internal/reminders/run",
    "requestMethod": "GET"
  }
}
```

What that gives us:

- **No secret to copy anywhere.** When `CRON_SECRET` is set on the project, Vercel sends `Authorization: Bearer <CRON_SECRET>` with every scheduled request, so the existing check keeps working and the secret never leaves Vercel.
- **Every 15 minutes on Hobby**, inside a 15-minute jitter window, which is the plan's maximum. The hour-before reminder therefore goes out between 45 and 60 minutes before the visit.
- **Execution history per schedule** in the project's Schedules page, and each schedule can be paused, resumed or run once by hand without a redeploy.
- **Runs in Preview branches too**, so the schedule can be exercised on a preview deployment before it goes to production.

Two things to keep right:

1. Never declare the same job in both `crons` and `schedules`; the route would then run twice per occurrence. The `crons` entry was removed when the schedule was added.
2. After the migration the Schedules tab is the source of truth; the legacy Cron Jobs tab no longer lists the reminder job.

Run budget: 96 runs a day is about 2,900 a month, under the Hobby ceiling of 5,000 runs per billing period, so there is no room for a second frequent schedule on this project.

If the Schedules beta is ever unavailable, the fallback is any free scheduler that can send a custom header (for example cron-job.org): point it at `https://carepoint-api.vercel.app/api/v1/internal/reminders/run`, every 15 minutes, `GET`, with `Authorization: Bearer <CRON_SECRET>`. That stores the secret on someone else's server, which is why the in-Vercel schedule is preferred.

## Checking delivery

- `GET /api/v1/admin/manage/mail-test` (clinic admin) reports whether the server has a usable sender and whether the last send failed.
- Every appointment keeps `reminderChannel` and the two sent timestamps, so the record shows what went out and when.
