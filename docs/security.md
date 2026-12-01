# Security and privacy notes

## Implemented in this codebase

- Password hashing with bcrypt (12 rounds).
- JWT authentication, database-backed active-account checks, and role authorization for patient, doctor, and admin endpoints.
- Zod request validation, bounded JSON bodies, Helmet headers, compression, and rate limits.
- Generic production 500 responses and no production stack traces in API responses.
- Unique email and doctor/time-slot indexes; conditional slot reservation inside a MongoDB transaction.
- Doctor ownership checks for schedule and appointment access; admin-only management endpoints.
- Notification queries and read updates are scoped to the authenticated user; a foreign notification identifier is not readable or mutable.
- CSV export quotes field contents and prefixes potentially formula-like values to reduce spreadsheet formula-injection risk; exports remain restricted by the admin APIs that provide the rows.
- Explicit production checks for administrator password and JWT secret.
- Online payment checkout is created server-side from the authenticated patient's own invoice; amount and currency are derived from the database.
- Paymob secrets remain server-side; the checkout uses Paymob-hosted Unified Checkout and does not collect or store card data.
- Paymob transaction callbacks require HMAC-SHA512 verification with constant-time comparison, then match the provider order, integration ID, currency and exact amount. Refund initiation and automated refund reconciliation are not implemented yet.
- Payment attempt state and invoice balance changes are guarded by unique/conditional database operations and a MongoDB transaction; duplicate callbacks do not re-apply a paid invoice.

## Known limitations / release gates

- This is an educational portfolio system, not a certified electronic health record or a claim of regulatory compliance.
- Paymob integration still requires merchant-account configuration, HTTPS webhook exposure, test-mode end-to-end verification, callback replay/concurrency tests, and production reconciliation monitoring before real payments are accepted.
- JWTs are stored in sessionStorage in the current browser client. A public deployment should consider a same-site, secure, HTTP-only cookie design and a CSRF strategy.
- Add account lockout or progressive delays, password reset, email verification, MFA for privileged accounts, audit events, and secret rotation before public production use.
- Add authorization tests for every role and every object identifier, plus dependency and dynamic security scans.
- Add encrypted backups, restore tests, monitoring, and a retention/deletion policy before storing sensitive real-world data.
- Keep all test/demo patient data synthetic.


## Payment-specific controls

- Checkout is created server-side from the persisted invoice balance. The browser cannot set the payable amount.
- The checkout URL is returned only after the provider creates an intention.
- Provider callbacks are verified with HMAC-SHA512 and a constant-time comparison.
- The callback must match the configured integration, currency, expected amount, and provider order.
- Payment-attempt and invoice state changes are committed in a MongoDB transaction. A unique partial index permits at most one pending attempt per invoice.
- The browser redirect is not proof of payment. Only a verified provider callback can mark an invoice paid.
- Payment card details are not collected or stored by Carepoint.

## Additional hardening in the latest continuation

- Paymob transaction state is now classified explicitly: pending callbacks do not mark the attempt failed; only a final unsuccessful callback moves a pending attempt to failed; successful final callbacks continue through the existing transaction path. Ambiguous state flags are rejected.
- Doctor appointment status changes are recorded in the audit log within the same MongoDB transaction as the compare-and-set state transition.
- Admin deactivation/activation of patient and doctor accounts increments `tokenVersion`, invalidating outstanding JWTs when the account status changes. Password changes and logout also increment this version.

These source changes have not yet been validated against a live Paymob sandbox or an installed test environment.

## Remaining controls before production

The current deployment is single-clinic. Tenant isolation, private medical document storage, tested backup restoration, central monitoring, and formal privacy/retention procedures are required before a multi-clinic or real-patient production launch.


## Additional callback and session behavior

Paymob webhook handling distinguishes non-terminal `pending=true` events from final success/failure outcomes. Pending events keep the attempt payable; only a final unsuccessful callback can mark a pending attempt failed. This behavior has unit-level regression coverage in source but has not been run through Vitest or a merchant sandbox in this environment. Refund reconciliation remains unsupported.

JWT invalidation is account-wide through `User.tokenVersion`: logout, password changes and admin patient/doctor status changes increment the value. Existing tokens are rejected by authentication middleware. There is no refresh-token rotation or per-device session model, and browser access tokens remain in `sessionStorage`.
