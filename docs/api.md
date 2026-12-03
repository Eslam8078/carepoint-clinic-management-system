# API reference

Base URL: `/api/v1`. Successful responses use `{ "data": ... }`; paginated responses include `meta`. Errors use `{ "error": { "message": ..., "details": ... } }`.

## Authentication

- `POST /auth/register` — body: `{ fullName, email, password, phone? }`. Creates a patient account.
- `POST /auth/login` — body: `{ email, password }`. Returns `{ user, token }`.
- `GET /auth/me` — requires `Authorization: Bearer <token>`.

## Discovery

- `GET /specialties` — active specialties.
- `GET /doctors?page=1&limit=12&specialtyId=<id>` — active doctors; pagination metadata returned.
- `GET /doctors/:id/availability?date=YYYY-MM-DD` — future slots on the specified UTC date.

## Scheduling

- `GET /schedules/doctors/:doctorId` — doctor or admin; doctors may access only their own schedule.
- `POST /schedules/doctors/:doctorId` — `{ dayOfWeek, startTime, endTime, slotDurationMinutes?, isActive? }`.
- `PATCH /schedules/:id` — update a schedule with ownership checks and overlap validation.
- `POST /schedules/doctors/:doctorId/generate-slots` — admin only; body `{ from: 'YYYY-MM-DD', to: 'YYYY-MM-DD' }`, maximum 31 calendar days.

## Appointments

- `POST /appointments` — patient only; `{ timeSlotId, reason? }`.
- `GET /appointments/my` — patient's own appointments.
- `PATCH /appointments/:id/cancel` — patient may cancel their own future confirmed booking; optional `{ reason? }`.
- `PATCH /appointments/:id/reschedule` — patient may move their own future confirmed booking to an available future slot using `{ timeSlotId }`; reservation and release happen in one MongoDB transaction.
- `GET /appointments/doctor/my?page=1&limit=20` — doctor's appointments.
- `PATCH /appointments/:id/doctor-status` — doctor may progress a visit through allowed states.
- `GET /appointments/admin/all?page=1&limit=20&status=confirmed&from=<ISO>&to=<ISO>&search=<name-or-email>` — admin list with optional status/date/search filters.
- `PATCH /admin/manage/appointments/:id/status` — admin status transition.

Booking atomically changes an available slot to booked and creates an appointment inside a MongoDB transaction. MongoDB must run as a replica set. The unique `{ doctorId, startAt }` index prevents duplicate slot documents. Clients must treat HTTP `409` as a conflict and refresh availability.

## Admin management

- `GET /admin/dashboard`
- `GET /admin/reports/summary` — live report totals and appointment status counts.
- `GET /admin/manage/patients?page=1&limit=20&search=...`
- `PATCH /admin/manage/patients/:id/status` — `{ isActive: boolean }`
- `GET /admin/manage/doctors?page=1&limit=20&search=...`
- `POST /admin/manage/doctors` — creates user + doctor profile in a transaction; password must be at least 12 characters.
- `PATCH /admin/manage/doctors/:id` — specialty IDs, bio, duration, fee, appointment acceptance.
- `PATCH /admin/manage/doctors/:id/status` — `{ isActive: boolean }`
- `GET /admin/manage/specialties`
- `POST /admin/manage/specialties` — `{ name, description? }`
- `PATCH /admin/manage/specialties/:id` — update fields or deactivate with `isActive: false`.

## Status transitions

Admin transitions: `confirmed → checked_in | cancelled | no_show`, `checked_in → in_progress | cancelled`, `in_progress → completed`.
Doctor transitions: `confirmed → checked_in | no_show`, `checked_in → in_progress | no_show`, `in_progress → completed`. Future appointments cannot be marked no-show.

## Admin workflows added in the current development update

All routes below require an authenticated administrator unless otherwise noted.

- `POST /admin/manage/doctors` — create a doctor account and profile. Requires `fullName`, `email`, a password of at least 12 characters, and one or more active `specialtyIds`. Optional fields include `phone`, `bio`, `consultationDurationMinutes`, and `consultationFee`.
- `PATCH /admin/manage/doctors/:id/status` — activate or deactivate the doctor's user account with `{ "isActive": boolean }`. Deactivation also stops accepting new appointments.
- `PATCH /admin/manage/patients/:id/status` — activate or deactivate a patient account.
- `GET /admin/manage/specialties`, `POST /admin/manage/specialties`, `PATCH /admin/manage/specialties/:id` — list, create, and update specialties.
- `PATCH /admin/manage/appointments/:id/status` — update an appointment status subject to the allowed state-transition rules. Cancelling an appointment releases its reserved slot in the same transaction.
- `GET /admin/reports/summary` — returns patient and active-doctor totals, appointments created in the current calendar month, completed visits, and counts by appointment status.
- `GET /schedules/doctors/:doctorId` — view weekly schedule blocks (admin or owning doctor).
- `POST /schedules/doctors/:doctorId` — create a weekly schedule block; overlapping active blocks are rejected.
- `PATCH /schedules/:id` — update a schedule block (admin or owning doctor).
- `POST /schedules/doctors/:doctorId/generate-slots` — generate future slots for a date range of at most 31 days. The current implementation uses UTC for slot generation; clinic-local time zones and daylight-saving behavior remain a known limitation.

## Notifications

All endpoints below require a valid bearer token. Results are always scoped to the authenticated user.

- `GET /notifications?limit=20` — latest notifications plus an unread count (maximum 50 returned).
- `PATCH /notifications/:id/read` — mark one owned notification as read.
- `PATCH /notifications/read-all` — mark all of the current user's unread notifications as read.

Booking, cancellation, rescheduling, and doctor/admin status changes create best-effort in-app notifications for the affected patient and doctor. Notification failure does not roll back an appointment workflow.

## Exports and workspace preferences

CSV export is client-side for the rows currently loaded by the admin list or the metrics currently returned by reports. Appointment list filters are applied by the API before results are returned. UI theme, density, accent, and reduced-motion preferences are stored locally in the browser and do not modify clinical records.

## Clinical records and billing

All endpoints below require a bearer token. `GET /api/v1/clinical/records` returns the caller's permitted records. Doctors can create a record with `POST /api/v1/clinical/records` only for a completed appointment assigned to them. Doctors can create prescriptions and lab orders against their own medical records. Patients can read their own records, prescriptions, lab orders and invoices. Administrators can create invoices, record payments and inspect audit logs.

- `GET /api/v1/clinical/records`
- `POST /api/v1/clinical/records`
- `GET /api/v1/clinical/records/:id`
- `GET|POST /api/v1/clinical/prescriptions`
- `GET|POST /api/v1/clinical/lab-orders`
- `PATCH /api/v1/clinical/lab-orders/:id/result`
- `GET|POST /api/v1/clinical/invoices`
- `POST /api/v1/clinical/invoices/:id/payments`
- `GET /api/v1/clinical/audit-logs` (administrator only)


## Reviews

- `POST /api/v1/clinical/reviews` — patient submits one review for a completed appointment (`rating` 1–5, optional `comment`).
- `GET /api/v1/clinical/reviews` — patient sees their reviews, doctor sees approved reviews for their profile, and admin sees all reviews.
- `PATCH /api/v1/clinical/reviews/:id/moderation` — admin approves or rejects a pending review.

Public `GET /api/v1/doctors` responses include `rating.averageRating` and `rating.reviewCount`, calculated from approved reviews only.


## Online payments (Paymob)

- `POST /api/v1/payments/invoices/:invoiceId/checkout` — patient only; creates a short-lived Paymob Unified Checkout session for the caller's own invoice and returns `{ paymentId, checkoutUrl, amount, currency }`.
- `GET /api/v1/payments/mine` — patient only; lists the caller's payment attempts without returning checkout secrets or provider intention identifiers.
- `POST /api/v1/webhooks/paymob` — public provider callback; validates Paymob HMAC-SHA512 before processing the transaction. This endpoint is not a browser success endpoint.

The server calculates the outstanding invoice balance; clients cannot submit an amount, currency, invoice owner, or payment status. A unique pending-attempt index prevents concurrent checkout sessions for one invoice. A successful callback must match the configured integration ID, provider order ID, currency and exact amount. Invoice balance update, payment-attempt transition and audit record run in one MongoDB transaction. Repeated callbacks are idempotent.

Configure all `PAYMOB_*` variables together. Use the secret key, public key, integration ID and HMAC secret from the same Paymob environment (test credentials with test integration ID). The notification URL must be a public HTTPS URL. Keep the secret and HMAC values server-side only. The redirect URL is for user experience; it must never be used to mark an invoice paid. See the official [Paymob Intention API](https://developers.paymob.com/paymob-docs/intention-apis/create-intention) and [transaction callback security](https://developers.paymob.com/paymob-docs/developers/transaction-callbacks).

## Pre-visit intake questions

- `GET /api/v1/intake/questions?doctorId=` (patient): active questions for the doctor's specialties.
- `GET|POST /api/v1/intake/admin/questions`, `PATCH|DELETE /api/v1/intake/admin/questions/:id` (clinic admin): manage the question bank (2 to 10 options, single or multiple choice, optional `required`).
- `POST /api/v1/appointments` accepts `intakeAnswers: [{ questionId, answers: [string] }]`. Answers are validated against the doctor's current questions (required, valid option, single choice) and stored on the appointment with a copy of the question text. Doctors see them in `GET /appointments/doctor/my`.
