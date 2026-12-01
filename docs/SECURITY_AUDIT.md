# Carepoint Security Audit

**Assessment type:** repository-level static review. No penetration test, live infrastructure assessment or external vulnerability scan was performed.

## Controls observed in source
- bcrypt password hashing with 12 rounds.
- JWT authentication with expiry configuration and database-backed active-account check.
- Role middleware for patient, doctor and admin routes.
- Zod validation on many request boundaries.
- Helmet, CORS allowlist configuration, bounded JSON bodies, compression and rate limiting.
- Production error responses suppress stack traces.
- MongoDB unique indexes and conditional slot reservation.
- Clinical record reads are scoped by patient ID or doctor profile ID in the inspected routes.
- Notification reads/updates are scoped to the authenticated user.
- Paymob callback code validates HMAC-SHA512 and matches order, integration, currency and amount before transactionally updating payment/invoice state.
- Payment card details are delegated to hosted checkout; Carepoint does not collect card numbers.

## Risk register

| Risk | Severity | Status / required action |
|---|---|---|
| Single-clinic architecture; no tenant boundary | Critical | Do not enable SaaS multi-clinic use. Implement tenant membership/context and cross-tenant tests first. |
| JWT session lifecycle incomplete | High | Logout, password changes and account activation/deactivation invalidate access tokens through `tokenVersion`; refresh-token rotation, per-device sessions and secure-cookie migration remain open. |
| Browser token in sessionStorage | High | Evaluate HTTP-only secure same-site cookie architecture and CSRF defenses. |
| No password reset/email verification/MFA evidenced | High | Add recovery and verification; MFA for privileged users. |
| Clinical file storage/download authorization incomplete | High | Replace arbitrary URL approach with private managed storage and signed access. |
| Paymob live flow not sandbox-verified here | High | Verify callbacks using merchant test account and public HTTPS endpoint. |
| Timezone/DST support incomplete | High | Store clinic IANA timezone and test DST boundaries. |
| Audit coverage incomplete | Medium | Centralize audit events and redact metadata. |
| Login brute-force defenses limited to general rate limits | Medium | Dedicated login/registration rate limits and generic disabled-account response exist; add progressive delay/lockout and monitoring. |
| Dependency vulnerabilities not scanned | Medium | Install from lockfiles; run npm audit or approved scanner in CI. |
| No frontend/E2E test suite evidenced | Medium | Add automated critical-path and negative authorization tests. |
| Backups/restore/monitoring not verified | High | Complete staging restore drills and operational runbooks. |

## Security decisions and safe defaults
1. Do not store real patient information in demo fixtures.
2. Never trust role, patient ID, doctor ID, invoice amount or payment status from the browser.
3. Keep secrets in deployment secret stores or environment injection; never commit credentials.
4. Treat browser redirect as informational; only verified provider callbacks may settle invoices.
5. Scope every clinical query by authenticated ownership and, after migration, tenant membership.
6. Do not log passwords, tokens, payment secrets or unnecessary clinical content.
7. Return generic server errors in production and retain request IDs for support correlation.
8. Do not describe the project as HIPAA-certified or otherwise compliant without an independent assessment and applicable legal review.

## Paymob review
The inspected implementation includes a provider adapter, HMAC verification and transactional invoice/payment updates. This is promising code-level protection, not proof of a live integration. Required test cases include invalid HMAC, changed amount, wrong integration, wrong currency, wrong provider order, duplicate callback, concurrent callback, declined/pending/refunded/voided statuses and callback replay. Merchant credentials and a reachable HTTPS webhook were not supplied; production verification remains **unverified**.

## Release gates
- Tenant decision and isolation tests.
- Complete auth lifecycle and authorization matrix.
- Dependency scanning and lockfile-based reproducible builds.
- Paymob sandbox acceptance evidence.
- Private file storage and access tests.
- Backup restoration, monitoring, TLS, secret rotation and privacy/retention review.


## Security work completed in the 2026-11-03 continuation

- `PATCH /auth/me` uses a strict allowlist (`fullName`, `phone`, `preferredLanguage`); role, email, active state and administrative properties are not writable through this endpoint. The mutation and audit event share a MongoDB transaction.
- `PATCH /auth/me/password` requires the current password, applies bcrypt hashing and records a credential-change audit event. It increments `User.tokenVersion`; authentication middleware rejects JWTs whose version no longer matches the account.
- `POST /auth/logout` already existed in the inspected source: it increments `tokenVersion` and writes a logout audit event. Patient/doctor account status changes also increment `tokenVersion`. This revokes all access tokens for the account, not just one device.
- Doctor professional profile updates are restricted to biography and consultation duration and emit an audit event. Specialty assignments and account status remain administrator-controlled.
- Disabled-account login now returns the same generic 401 message as incorrect credentials; login and registration have dedicated rate limits, and logout revokes issued tokens by incrementing token version.
- Appointment booking rechecks that the doctor profile is accepting appointments and its user account is active inside the booking transaction.

These controls reduce specific risks but do not replace a full authorization matrix, dependency scanning, penetration testing or production operational review. The app still stores access tokens in `sessionStorage`; the patient/doctor profile forms do not constitute email verification, password recovery or MFA.


## Continuation update — 2026-11-03

- Pending Paymob callbacks no longer transition a pending payment attempt to `failed`. A later final success callback can still settle the invoice through the existing transaction path.
- Final unsuccessful callbacks transition only a currently pending attempt to `failed`. Ambiguous state flags are rejected. Refund reconciliation remains unsupported and must be treated as a release blocker for real-money operation.
- Doctor status updates for appointments now write the transition audit record in the same MongoDB transaction as the conditional state update.
- Patient registration UI now matches the API's 12-character password minimum. Password-change UI avoids calling the logout endpoint after the password change has already invalidated the presented token.
- The token invalidation mechanism was confirmed in source: logout, password change and admin account status changes increment `tokenVersion`; this is account-wide invalidation, not refresh-token rotation.


## Additional controls implemented in the latest continuation
- Clinical collection reads now write redacted audit metadata (resource type and result count) without copying clinical values into the audit details.
- Creating a medical record, prescription or lab order now commits the clinical resource and corresponding audit event in the same MongoDB transaction.
- Laboratory result status updates now use a compare-and-set status transition and commit the updated order plus audit event atomically.
- Legacy `resultFileUrl` values are excluded from lab-order API responses. There is still no private file upload/download feature; do not store clinical attachments as public URLs.
- Public doctor availability, appointment booking and appointment rescheduling check that a persisted slot still fits a currently active weekly schedule. This reduces stale-slot exposure following schedule edits. A race between a concurrent schedule edit and slot booking still requires replica-set integration testing.
- Registration, self-profile and admin doctor creation now validate phone input using a shared rule (allowed phone punctuation and 7–15 digits), without enforcing a country-specific prefix.

These are code-level improvements, not the result of a penetration test. They do not close the single-clinic tenant boundary, secure-cookie, email verification, MFA, private storage, dependency scanning or operational release gates.

- CSV serialization has a pure unit-tested implementation for quoting and neutralizing spreadsheet formula prefixes. The client CI job now runs the tests; CI execution is pending.

- Patient appointment booking, cancellation and rescheduling now create audit events in the same MongoDB transaction as slot/appointment changes. Invoice creation, review submission and review moderation also commit their audit event with the resource mutation.
