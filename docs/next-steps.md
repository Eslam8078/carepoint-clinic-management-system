# Release checklist

## Implemented in the current portfolio release
- [x] Patient registration/login and current-user endpoint.
- [x] Public specialty/doctor discovery and availability endpoint.
- [x] Role middleware for patient, doctor, and admin routes.
- [x] Transaction-backed booking and slot release on cancellation.
- [x] Patient appointment rescheduling API and portal action with atomic new-slot reservation and old-slot release (integration testing still required).
- [x] Doctor schedule CRUD with ownership and overlap checks.
- [x] Future slot generation over a bounded date range.
- [x] Admin patient/doctor/specialty management API foundations.
- [x] Doctor appointment listing and controlled status transitions.
- [x] Admin appointment status management and dashboard aggregates.
- [x] Docker Compose, reverse proxy, health/readiness checks, and operational docs.
- [x] Data-backed dashboard summary and initial admin list views.

## Still required before a defensible production claim
- [ ] Install dependencies and pass server tests/build plus client build in CI.
- [ ] Add database integration tests for concurrent booking/cancellation/rescheduling against a replica set.
- [ ] Add complete create/edit forms and validation feedback for every admin page.
- [ ] Add end-to-end tests for patient and doctor flows.
- [ ] Add audit logs, password reset/email verification, MFA for privileged users, and a reviewed secure cookie strategy.
- [ ] Add clinic timezone and daylight-saving-aware slot generation; current slot generation uses UTC.
- [ ] Expand demo seed fixtures and verify repeatable cleanup/idempotency in an isolated test database.
- [ ] Add accessibility review, Arabic/English UI, and complete empty/loading/error states.
- [ ] Add backups, restore drills, monitoring, alerting, TLS, dependency scanning, and privacy/legal review.
- [ ] Do not load real patient data before the above gates are reviewed and approved.

## Suggested one-month individual delivery sequence

- Week 1: stabilize requirements/schema, auth, doctor/specialty management, seed data.
- Week 2: schedules, slot generation, booking/cancellation concurrency tests.
- Week 3: connect patient/doctor/admin workflows, search, responsive UI, error states.
- Week 4: integration/E2E testing, documentation, deployment rehearsal, demo script, CV screenshots.

## Newly implemented in this iteration

- Admin UI to create doctor accounts and profiles using active specialties.
- Admin actions to activate/deactivate patient and doctor accounts.
- Admin appointment status controls that submit transitions to the backend's validated state machine.
- Specialty management UI for creating, listing, and toggling active status.
- Doctor schedule management UI to add weekly hours, pause/reactivate schedule blocks, and generate future bookable slots for a date range.
- Live report summary API and dashboard page for patient totals, active doctors, monthly appointment creation, completed visits, and appointment status distribution.

## Latest continuation changes

- Paymob webhook processing distinguishes pending provider events from final unsuccessful events. Pending events no longer close a checkout attempt as failed. Added regression tests for pending, succeeded, failed, voided/errored and ambiguous states.
- Doctor appointment status transitions are written to the audit log atomically with the appointment state transition.
- Patient registration UI now enforces the backend's 12-character password minimum.
- Password-change flow now clears local session state without attempting a second server logout using an already-revoked token.

## Verification status

TypeScript source files passed syntax transpilation with the globally available TypeScript compiler API. Full type-checking, frontend production build, backend build, and Vitest execution are **not verified** because dependency installation was blocked by DNS/network access (`EAI_AGAIN`) and `node_modules` is unavailable in this environment. The manual checklist in `test-plan.md` still needs to be run against a configured MongoDB replica set.

## Current clinical module status

Implemented in the current source: medical records tied to completed doctor appointments, doctor prescriptions, laboratory orders and result updates, invoices with partial payments, administrative audit history, patient/doctor clinical views, and administrative clinical and audit pages.

Still required before production: managed file uploads and access-controlled result downloads, email provider integration and reminder scheduling, review moderation, multi-clinic tenant isolation, branch and subscription management, complete end-to-end coverage, backup/restore drills, and a production security review. These items should not be enabled for real patient data until the security and operational controls are completed.


## Latest continuation — 2026-11-03

- Clinical record, prescription and lab-order creation now write their audit entry in the same MongoDB transaction.
- Laboratory status transitions are extracted to a pure policy module, validated with dedicated unit tests, and updates/audit events are atomic.
- Clinical list reads (records, prescriptions, laboratory orders, invoices and reviews) now create audit events containing only resource/count metadata.
- Lab-order responses no longer expose legacy `resultFileUrl` values until secure private file storage and download authorization exist.
- Schedule date parsing rejects impossible calendar dates; the slot-generation window is validated as an inclusive maximum of 31 calendar days.
- Availability listing, booking and rescheduling check persisted slots against current active doctor schedule windows to reject stale slots after schedule edits.
- Patient invoice cards now show successful payment history by amount, payment method, date and optional reference.
- Patient registration/profile and admin doctor account creation share phone input validation without hard-coding one country's dialing prefix.

Verification in this continuation: TypeScript/TSX syntax transpilation and targeted pure-helper smoke checks passed. npm install timed out; full type-check/build/Vitest, MongoDB replica-set concurrency tests and Paymob sandbox checks were not executed.

- Added a frontend Vitest script and CSV serialization tests; CI now runs the client tests after the build. The tests still need execution in dependency-enabled CI.

- Added transactional audit events for patient booking/cancellation/rescheduling, invoice creation, review submission and review moderation.
