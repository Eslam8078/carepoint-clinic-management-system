# Verification plan

## Automated checks

- `cd server && npm test`
- `cd server && npm run build`
- `cd client && npm run build`
- Add/retain tests for invalid input, duplicate email, role restrictions, doctor schedule ownership, and appointment status transitions.

## Manual acceptance checks

1. Register a patient; confirm passwords are never returned by `/auth/me`.
2. Log in with wrong credentials and confirm a generic 401 response.
3. Verify a patient cannot access admin routes or another patient's bookings.
4. Create a doctor and schedule; reject overlapping schedules.
5. Generate slots for a short date range and confirm only future slots are created.
6. Send two concurrent booking requests for the same slot; exactly one must succeed.
7. Cancel a future booking; verify the slot is released once and the appointment remains in history.
8. Reschedule a future booking to an available slot; verify the old slot is released and the new slot is linked to the same appointment.
9. Try rescheduling to an occupied/past slot and confirm the transaction leaves the original booking unchanged.
10. Verify doctor status transitions and ownership restrictions.
11. Verify inactive doctors do not appear in public search or availability.
12. Stop MongoDB and confirm readiness health check returns 503.
13. Run restore drills against backups in a staging environment.

## Release rule

Do not call the system production-ready until all automated checks pass in CI, manual acceptance checks are recorded, and operational/privacy release gates are approved.

## Additional admin workflow checks

- [ ] Admin can create a doctor only with a unique email, valid active specialties, and a password of at least 12 characters.
- [ ] Admin can activate/deactivate patient accounts and doctor accounts; inactive doctors must stop appearing in public doctor discovery.
- [ ] Admin can create, deactivate, and reactivate specialties; duplicate specialty names should return a conflict response.
- [ ] Admin appointment status changes reject invalid transitions; cancelling a booking releases the linked slot atomically.
- [ ] Report summary totals match database fixtures for patients, active doctors, current-month appointments, completed visits, and status counts.
- [ ] Schedule creation rejects overlapping active schedule blocks and accepts non-overlapping blocks.
- [ ] Slot generation handles the inclusive date range, skips past slots, preserves existing slots, and refuses ranges longer than 31 days.
- [ ] Verify the schedule UI and booking UI agree on the same time zone before real-world use (currently UTC; local time zone support is still required).

## Latest additions to verify manually

- Create a booking as a patient and confirm that the patient and doctor receive scoped in-app notifications.
- Cancel and reschedule a future booking and verify the other appointment party receives the right notification.
- Mark one notification read, then use mark-all-read; verify the unread counter updates. Attempt to read another user's notification ID and confirm the API returns 404.
- Filter admin appointments by status, from/to date and patient or doctor name; compare the filtered results with MongoDB.
- Export currently loaded patients, doctors, appointments and report metrics to CSV; inspect Unicode names, commas, quotes and line breaks.
- Switch light/dark themes, accent color, compact mode and reduced motion; reload the browser and verify settings persist.
- Test Ctrl/Cmd+K, quick page navigation, Esc dismissal, mobile popovers, and keyboard-only access.
- Validate reduced-motion behavior using both the saved setting and the operating-system preference.


## Review workflow checks

- A patient can submit a review only for their own completed appointment.
- A second review for the same appointment is rejected by the unique appointment index.
- A patient cannot submit a review for another patient's appointment or an appointment that is not completed.
- Pending and rejected reviews are excluded from public doctor rating aggregates.
- Only administrators can approve or reject reviews.
- Patient review listing includes that patient's pending, approved, and rejected reviews; doctor listing includes approved reviews only.

## Invoice workflow checks

- An invoice can be created only for a completed appointment.
- The unique appointment index prevents duplicate invoices for one visit.
- Concurrent payment attempts cannot increase the paid amount beyond the invoice total.


## Demo seed verification

- Run the demo seed only in a development environment with a dedicated `DEMO_PASSWORD`.
- Confirm the seeded patient can sign in and view the synthetic completed visit, medical record, prescription, lab request, and invoice.
- Confirm the patient can submit one review for the completed visit and that the review remains pending until admin moderation.
- Re-run the seed and verify that it does not create duplicate sample appointments, records, prescriptions, lab orders, or invoices.


## Paymob payment acceptance checks

- [ ] With Paymob variables unset, checkout fails closed with a service-unavailable response and no provider request.
- [ ] A patient cannot create checkout for another patient's invoice, a void invoice, or a fully paid invoice.
- [ ] The client cannot choose the amount or currency; the amount sent to Paymob equals the outstanding invoice balance in piasters.
- [ ] A profile without a valid international phone number cannot start checkout.
- [ ] Two concurrent checkout requests for the same invoice cannot create two active pending attempts.
- [ ] Invalid/missing HMAC callbacks are rejected and do not mutate invoices or attempts.
- [ ] Valid callbacks with a mismatched order, integration ID, currency or amount are rejected.
- [ ] A successful callback atomically marks the attempt paid and updates the invoice exactly once.
- [ ] Replaying the same successful callback does not add a second invoice payment.
- [ ] Failed, pending, voided and refunded transactions do not mark the invoice paid.
- [ ] The browser redirect alone never changes payment status.
- [ ] Test-mode card and wallet flows are verified against the merchant's enabled integration methods before enabling production credentials.


## Additional Paymob transaction-state regression tests

- A signed callback with `pending=true` must leave the payment attempt pending and must not fail or settle the invoice.
- A later signed final success callback for the same order can still settle the invoice exactly once.
- A signed final decline (`pending=false`, `success=false`) moves only a pending attempt to failed.
- Missing/ambiguous transaction state flags are rejected instead of being guessed as a decline.

## Additional session and UI checks

- After password change, the current user is locally signed out without calling the logout endpoint using an access token whose token version has already been revoked.
- Registration form minimum password length matches the API policy (12 characters).
- Doctor appointment status changes create an audit event in the same database transaction as the state update.

## Payment provider signature tests

- A valid Paymob HMAC is accepted.
- A changed amount with the original HMAC is rejected.
- Malformed and incorrectly sized signatures are rejected.
- In the Paymob test environment, verify success, decline, callback replay, duplicate callback, mismatched currency, mismatched amount, wrong integration ID, and expired checkout.
- Verify the browser redirect never changes invoice status.


## Second continuation regression checks

- A valid HMAC callback with `pending=true` leaves the PaymentAttempt in `pending` and does not change the Invoice.
- A later final successful callback for the same provider order settles the invoice once.
- Final unsuccessful callbacks only transition a still-pending attempt to `failed`.
- Ambiguous callback transaction flags are rejected.
- Doctor appointment state changes and audit entries commit or roll back together.
- Registration form rejects passwords shorter than 12 characters, matching the API schema.
- Password-change success clears the local client session without issuing a logout request with an already-invalid token.


## Appointment no-show regression tests

- A confirmed appointment cannot be marked `no_show` before its scheduled `endAt`, even if `startAt` has passed.
- Admin and doctor no-show actions become eligible only at or after `endAt`.
- A doctor cannot mark an appointment `no_show` after the patient has already checked in.


## Appointment history pagination checks

- Patient history defaults to page 1 and a maximum of 50 records in the portal.
- Requesting a later page returns a non-overlapping slice in descending appointment start order.
- `limit=0`, negative pages and limits above 100 are rejected by the API.
- Load older appends records without dropping or duplicating the currently displayed page.

- Appointment history pagination query schema defaults to page 1 / limit 50 and rejects invalid page/limit bounds.


## Additional regression acceptance cases
- [ ] Generate slots for an active doctor schedule, pause or change the schedule, then verify that stale slots are no longer returned by public availability.
- [ ] Attempt booking and rescheduling with a stale slot ID that is no longer covered by an active schedule; the operation must fail and leave the previous appointment/slot state unchanged.
- [ ] Verify a slot with seconds/milliseconds offsets or a cross-midnight range is never considered a valid generated schedule slot.
- [ ] Verify clinical create operations and their audit events commit/rollback together.
- [ ] Verify lab-result state transition and audit event commit/rollback together; invalid backward/skipped transitions must be rejected.
- [ ] Verify access to clinical collection lists writes a redacted audit event without recording diagnosis, symptoms, prescription text or lab result contents.
- [ ] Verify legacy lab `resultFileUrl` values are not exposed to API consumers until private file storage/download authorization is implemented.
- [ ] Verify patient invoice payment history displays every persisted successful payment with amount, method, timestamp and reference, without treating pending payment attempts as settled.
- [ ] Run `cd client && npm test` in CI and verify CSV formula-prefix neutralization and field escaping.
