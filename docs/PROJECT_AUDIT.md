# Carepoint — Project Audit

**Audit basis:** static inspection of the supplied repository archive. This is not a production penetration test or runtime acceptance report.
**Repository shape:** React/TypeScript client, Express/TypeScript API, MongoDB/Mongoose, modular-monolith structure, Docker Compose, CI workflow.
**Overall assessment:** useful graduation-project foundation; not yet defensible as a multi-clinic production SaaS.

## Executive findings

| Area | Observed state | Assessment |
|---|---|---|
| Architecture | Modular monolith; separate client/server | Appropriate for current scope |
| Authentication | bcrypt password hashes, JWT, active-account check, role middleware | Implemented; lifecycle controls incomplete |
| Tenant isolation | Existing documentation explicitly calls current release single-clinic | Critical blocker for SaaS claim |
| Scheduling | Transaction-backed slot reservation, cancellation and rescheduling | Good design; replica-set concurrency tests still required |
| Clinical data | Records, prescriptions, lab orders and invoices modeled | Core workflows present; deeper lifecycle and authorization tests required |
| Payments | Paymob hosted checkout and HMAC verification code | Integration exists; merchant sandbox verification remains a release gate |
| Frontend | Role portals and admin pages | Some flows/pages are generic; full patient/doctor UX and accessibility verification incomplete |
| Tests | Appointment service and Paymob provider tests | Narrow coverage; no frontend/E2E suite found |
| Documentation | Existing architecture, API, security, deployment, test plan and ERD docs | Useful but incomplete relative to requested package |
| Deployment | Dockerfiles, Compose, Mongo initialization and CI | Configuration present; full workflow not verified in this environment |

## Findings register

### A-01 — No multi-tenant isolation
- **Severity:** Critical
- **Affected:** all tenant-owned models and queries; `server/src/modules/**`; authentication/request context; indexes.
- **Why it matters:** the current design is explicitly single-clinic. A `clinicId` field alone would not protect records unless every read, write, aggregation, populate and background operation is scoped.
- **Proposed solution:** follow `docs/TENANT_MIGRATION_PLAN.md`: define Clinic and ClinicMembership models, resolve authorized membership at authentication, add immutable tenant context, enforce tenant filters across every query/aggregation/background job/file, and add compound indexes plus cross-tenant negative tests.
- **Status:** Not implemented. Must be designed as a schema migration before enabling multiple clinics.

### A-02 — JWT lifecycle is incomplete
- **Severity:** High
- **Affected:** `server/src/modules/auth/auth.service.ts`, auth routes, `client/src/api.ts`, login form.
- **Why it matters:** tokens are signed with an expiry and account-wide invalidation is implemented through `tokenVersion`, but there is no refresh-token rotation, per-device session management, password reset, email verification or MFA. Client documentation notes sessionStorage token storage.
- **Proposed solution:** choose and document an access/refresh lifecycle; rotate and revoke refresh tokens; consider secure HTTP-only same-site cookies plus CSRF protection; add reset/verification flows and privileged-account MFA.
- **Status:** Partially implemented. Source already includes token-version invalidation on logout and password change; this review confirmed that admin patient/doctor activation status changes also increment the version. Refresh-token rotation, per-device session management, secure-cookie migration, password reset, email verification and MFA remain open.

### A-03 — Dependency installation and executable verification unavailable
- **Severity:** High
- **Affected:** server/client package manifests, CI workflow, all automated checks.
- **Why it matters:** no lockfiles or node_modules were included in the supplied archive; dependency installation was blocked by DNS/network access (`EAI_AGAIN` from `registry.npmjs.org`). Builds and tests therefore cannot be honestly reported as passing.
- **Proposed solution:** run clean installs in a network-enabled CI environment, commit lockfiles, run backend tests/build and frontend build, and retain CI logs.
- **Status:** Blocked; not verified.

### A-04 — Scheduling timezone model is UTC-only
- **Severity:** High
- **Affected:** schedule and slot generation modules, schedule UI, API docs.
- **Why it matters:** clinic-local working hours can drift relative to UTC and daylight-saving changes; current test plan itself records this limitation.
- **Proposed solution:** persist an IANA timezone per clinic; calculate local schedule boundaries with a timezone-aware library; store instants in UTC; test DST gaps/folds.
- **Status:** Not implemented.

### A-05 — Clinical document/file handling is not complete
- **Severity:** High
- **Affected:** `server/src/modules/clinical/clinical.routes.ts`, `clinical.models.ts`.
- **Why it matters:** lab result file URL is represented as a string; no private file storage/download authorization pipeline is evidenced.
- **Proposed solution:** private object storage, allowlisted content types, size limits, malware scanning where available, opaque object keys, short-lived authorized download URLs and access audit events.
- **Status:** Not implemented.

### A-06 — Clinical access needs comprehensive object-level tests
- **Severity:** High
- **Affected:** clinical routes/models and doctor/appointment modules.
- **Why it matters:** some doctor routes filter by doctor profile and patient routes filter by patient ID, but this is not proof that every clinical object and every mutation is protected across all roles.
- **Proposed solution:** create authorization matrix tests for list/detail/create/update operations, foreign IDs, inactive users and cross-clinic IDs.
- **Status:** Partially implemented; tests incomplete.

### A-07 — Audit coverage and immutability need review
- **Severity:** Medium
- **Affected:** `clinical.models.ts`, clinical routes, admin management routes.
- **Why it matters:** audit entries are created for selected clinical/payment operations, but complete coverage for profile changes, account status, schedule changes, admin actions and denied access is not established. Audit details use a flexible Mixed field.
- **Proposed solution:** central audit service with action allowlist, structured/redacted metadata, append-only application permissions, actor/tenant/resource context and retention policy.
- **Status:** Partial. Profile and doctor professional-profile updates now emit audit events; the remaining administrative/scheduling actions still need centralized audit coverage.

### A-08 — Account enumeration and login abuse controls need strengthening
- **Severity:** Medium
- **Affected:** auth routes/service and app rate limits.
- **Why it matters:** registration duplicate-email behavior can disclose account state, although login responses are now generic for incorrect credentials and disabled accounts. Rate limiting is present but no progressive per-account delay or lockout is evidenced.
- **Proposed solution:** consistent externally observable auth responses where appropriate, account/IP throttling, monitoring and safe recovery flows.
- **Status:** Improved: disabled-account login now returns the same 401 message as invalid credentials. Per-account progressive delay/lockout and monitoring remain open.

### A-09 — Review workflow exists in schema but needs full verification
- **Severity:** Medium
- **Affected:** clinical models/routes and frontend portal.
- **Why it matters:** DoctorReview schema and unique appointment index exist; verify all review creation/moderation/listing APIs and UI end to end.
- **Proposed solution:** tests for completed own appointment, one review per appointment, pending visibility and admin-only moderation.
- **Status:** Schema exists; end-to-end verification not established.

### A-10 — Frontend automated tests are absent from package scripts
- **Severity:** Medium
- **Affected:** `client/package.json`, client source.
- **Why it matters:** no frontend test script or test framework is declared in the client manifest.
- **Proposed solution:** add focused component tests for auth, forms, role navigation and booking; add browser E2E tests for critical workflows.
- **Status:** Not implemented.

### A-11 — Documentation package is incomplete
- **Severity:** Medium
- **Affected:** `docs/`.
- **Why it matters:** the original repository documentation did not include a complete SRS, database design, user manual, defense Q&A, final delivery report or presentation; the audit package now adds these baseline artifacts.
- **Proposed solution:** maintain implementation-truthful docs and mark unverified claims clearly.
- **Status:** Baseline documentation package exists; it has been updated to reflect the profile/security changes in this continuation. Runtime-generated screenshots and final verified test results remain outstanding.

### A-12 — Production operational controls are not evidenced
- **Severity:** High
- **Affected:** deployment, backup, monitoring and operations.
- **Why it matters:** backups/restore drills, alerting, TLS termination and incident response are release gates for sensitive health/financial data.
- **Proposed solution:** staging restore rehearsal, monitoring/alerts, TLS, secret rotation, retention/deletion policy and incident runbook.
- **Status:** Not verified.

## Prioritized implementation plan

| Priority | Work | Dependencies | Acceptance criteria |
|---|---|---|---|
| P0 | Decide single-clinic graduation scope vs SaaS tenant migration | Product/academic scope decision | Scope is explicit; no multi-tenant claims unless tenant tests pass |
| P0 | Auth lifecycle and object authorization tests | Test DB, auth fixtures | Foreign patient/doctor/resource IDs return safe denial; logout/revocation behavior tested |
| P0 | Appointment concurrency integration tests | MongoDB replica set | Concurrent same-slot requests yield exactly one confirmed booking |
| P0 | Paymob sandbox verification | Merchant sandbox credentials + public HTTPS callback | HMAC, amount, currency, integration, replay and duplicate callback tests pass |
| P1 | Clinic timezone and scheduling | Timezone decision | DST and clinic-local hours test matrix passes |
| P1 | Private clinical file handling | Storage provider | Unauthorized download denied; type/size validation and audit tested |
| P1 | Frontend tests and E2E | Stable API/test DB | Patient-to-review journey and negative access cases pass |
| P1 | Audit coverage and admin forms | Audit contract | Sensitive mutations create redacted immutable audit events |
| P2 | Accessibility, Arabic/English, RTL and responsive QA | UI scope | Keyboard, screen-reader labels, RTL and mobile acceptance checks recorded |
| P2 | Production operations | Hosting environment | TLS, backup restore, monitoring and recovery procedures verified |

## Audit limitations
- Inspection was performed against the supplied ZIP, not a live deployment.
- No real database, Paymob merchant account, production credentials or staging environment was supplied.
- Dependency installation was blocked by DNS/network access; builds and automated tests were not verified.
- No claim of regulatory compliance or production readiness is made.


## Continuation implementation update — 2026-11-03

The following application changes were made after the initial audit package:

- Added authenticated `PATCH /api/v1/auth/me` for a user's own full name, phone and preferred language. The strict request schema rejects role, account status, permissions and email changes.
- Added authenticated `PATCH /api/v1/auth/me/password`; it verifies the current password, hashes the new password with bcrypt, increments a token version and records an audit event in a MongoDB transaction.
- Added token-version checking to JWT authentication so password changes invalidate previously issued access tokens.
- Changed disabled-account login failure to the same generic 401 response used for invalid credentials; the auth router also applies separate login and registration rate limits, and logout increments the token version.
- Added authenticated doctor-only `GET/PATCH /api/v1/doctors/me/profile` for biography and appointment duration; changes are audited.
- Added doctor portal controls for adding, pausing and reactivating the doctor’s own weekly schedule blocks; slot generation remains administrator-only.
- Added patient/doctor/admin UI for general profile settings and doctor UI for permitted professional profile fields.
- Rechecked doctor active status inside the booking transaction immediately before creating an appointment.
- Corrected the sample Paymob environment files so the webhook/redirect URLs are blank when Paymob is disabled; the previous placeholders made the all-or-none configuration check fail on a default copied file.
- Made Paymob HMAC verification accept an explicit secret parameter for deterministic unit testing while retaining the configured secret as the production default.
- Added auth schema tests covering forbidden profile fields, password-change validation and registration role spoofing.

**Verification:** 71 TypeScript/TSX source files were transpiled with the globally installed TypeScript compiler API with zero syntax diagnostics. This is a syntax check only, not a TypeScript type-check or production build. `npm install` could not reach `registry.npmjs.org` (`EAI_AGAIN` DNS/network error), so Vitest, backend build, frontend build, MongoDB integration tests and Paymob sandbox tests remain unrun.


### Continuation changes — 2026-11-03 (second pass)

- **Paymob callback state handling:** `pending=true` is now a non-terminal event and no longer marks a payment failed. A final unsuccessful callback can fail only an attempt that remains pending. Regression unit tests cover pending, success, failure, voided/errored and ambiguous states.
- **Doctor appointment audit:** doctor-triggered status transitions now persist an audit event in the same MongoDB transaction as the conditional appointment update.
- **Registration UX:** browser-side minimum password length now matches the API's 12-character policy.
- **Password-change UX:** after the server increments `tokenVersion`, the client clears local state without making a second logout request with the now-invalid token.
- **Session invalidation clarification:** the source already implemented logout revocation, password-change revocation and account-status revocation via `tokenVersion`; this is global to the account and does not provide refresh-token rotation or per-device sessions.


## Scheduling rule correction — 2026-11-03

- The no-show guard now compares the current time with the appointment `endAt`, not only `startAt`, so a booking cannot be marked as a no-show while its scheduled duration is still in progress.
- Doctor transition rules no longer allow `checked_in → no_show`.
- Added deterministic unit tests for early, exact-end and post-end no-show decisions.


## Appointment history scalability update — 2026-11-03

- Patient appointment history now accepts validated `page` and `limit` query parameters (maximum 100) and returns pagination metadata.
- Patient and doctor portals load the first 50 appointments and expose a Load older appointments action for subsequent pages.

- Patient appointment history now has bounded pagination (default page size 50, maximum 100), and both patient and doctor portals support loading older appointments.


### A-13 — Clinical read and write audit coverage needed stronger guarantees
- **Severity:** High
- **Affected:** `server/src/modules/clinical/clinical.routes.ts`, clinical models.
- **Why it matters:** Sensitive collection reads and clinical mutations need traceable audit events. A successful write followed by an audit failure should not leave an unlogged clinical change.
- **Proposed solution:** Audit sensitive list reads, create clinical records/prescriptions/lab orders, and complete lab result transitions. Commit write and corresponding audit record in one transaction. Avoid returning untrusted/public file URLs.
- **Status:** Improved in this continuation. List reads of records, prescriptions, laboratory orders, invoices and reviews now generate audit events; record/prescription/lab-order creation and lab result updates persist with the audit event in the same MongoDB transaction. More endpoints and denied-access events still need coverage.

### A-14 — Schedule edits could leave previously generated slots visible/bookable
- **Severity:** High
- **Affected:** `server/src/modules/schedules/schedule.routes.ts`, `server/src/modules/doctors/doctor.routes.ts`, `server/src/modules/appointments/appointment.service.ts`.
- **Why it matters:** Previously generated slots are persisted separately from weekly schedule rows. Pausing or changing a schedule could leave stale slots available unless each operation validates the current schedule.
- **Proposed solution:** Filter public availability through active schedule windows and re-check the selected slot against active schedules inside booking and rescheduling transactions. Add pure tests for paused schedules, weekday mismatch, duration and working-hour boundaries.
- **Status:** Implemented in source; database concurrency behavior between simultaneous schedule edits and booking still needs integration testing.

### A-15 — Phone input validation was permissive
- **Severity:** Medium
- **Affected:** auth registration/profile schemas and admin doctor creation.
- **Why it matters:** Arbitrary alphabetic values could be stored as a phone number and later fail payment/contact workflows.
- **Proposed solution:** Validate allowed phone characters and 7–15 digits consistently while allowing an empty string to clear an optional profile phone. Avoid assuming one country prefix.
- **Status:** Implemented at Zod boundaries for patient registration, self-profile updates and admin-created doctor accounts. Historical records still require a data-quality review.

### A-16 — Patient invoice UI did not expose successful payment history details
- **Severity:** Medium
- **Affected:** `client/src/components/portal/ClinicalWorkspace.tsx`, `client/src/styles.css`.
- **Why it matters:** Showing only paid amount and status does not let a patient inspect when or how payments were recorded.
- **Proposed solution:** Render persisted invoice payment entries (amount, method, timestamp and optional reference) under each invoice.
- **Status:** Implemented in the patient/clinical workspace. Frontend build and browser verification remain pending.

### A-17 — Frontend unit test coverage was missing
- **Severity:** Medium
- **Affected:** `client/package.json`, CSV export utility and CI.
- **Why it matters:** CSV exports are security-sensitive because spreadsheet formulas may execute when a CSV is opened. The client previously had no test script.
- **Proposed solution:** Extract a pure CSV serializer and test quoting, Unicode, newline and formula-injection handling. Run client tests in CI.
- **Status:** Implemented in source; dependency installation and Vitest execution remain pending.

- This continuation also added transactional audit events for patient appointment booking/cancellation/rescheduling, invoice creation, review submission and review moderation.
