# Testing Documentation

## Strategy
Use a layered strategy:
1. Unit tests for pure business rules and provider signature validation.
2. Service tests for booking and payment state transitions.
3. API integration tests against an isolated MongoDB replica set.
4. Frontend component tests for forms, navigation and error states.
5. Browser E2E tests for patient, doctor and admin journeys.
6. Negative authorization tests for foreign resources and tenant boundaries.

## Existing automated tests found
- `server/src/modules/appointments/appointment.service.test.ts`
- `server/src/modules/payments/paymob.provider.test.ts`
- `server/src/modules/auth/auth.schemas.test.ts` (added in the 2026-11-03 continuation)

The client package has no test script/framework declared in the supplied manifest.

## Commands
```bash
cd server
npm ci
npm test
npm run build

cd ../client
npm ci
npm run build
```

A MongoDB replica set is required for transaction-backed integration tests. Never point test configuration at production data.

## Verification performed for this delivery
- Repository/archive inspection: completed.
- Dependency installation: attempted; blocked by DNS/network failure reaching `registry.npmjs.org` (`EAI_AGAIN`).
- Backend Vitest suite: not run; dependencies unavailable. Three test files are present, but none are claimed as passing.
- Backend TypeScript build: not run; dependencies unavailable.
- Frontend production build: not run; dependencies unavailable.
- MongoDB integration/concurrency tests: not run; no configured test replica set supplied.
- Paymob sandbox callbacks: not run; no merchant credentials or public callback endpoint supplied.
- Docker deployment: not run.

## Required test cases
- Registration/login invalid credentials, duplicate email and inactive account.
- Role matrix for patient, doctor and admin.
- Patient cannot access another patient's records/invoices/appointments.
- Doctor cannot access another doctor's appointments or clinical records.
- Admin-only moderation and management.
- Concurrent same-slot booking: exactly one succeeds.
- Cancellation/reschedule rollback leaves no orphaned slot.
- Medical record requires completed appointment and authorized doctor.
- Prescription/lab order must reference a record owned by the doctor.
- Invoice uniqueness and payment balance cannot exceed total.
- Invalid HMAC, wrong order/integration/currency/amount and duplicate Paymob callbacks.
- Review eligibility and moderation.
- Notification recipient isolation.
- Cross-clinic isolation after tenant migration.

- TypeScript/TSX syntax transpilation: 71 source files transpiled with zero syntax diagnostics using the globally installed TypeScript compiler API; this does not establish type correctness or successful builds.


## Latest regression coverage added (execution pending)

- Paymob state classifier: pending, successful, final unsuccessful, voided/errored and ambiguous callback state.
- Appointment no-show timing: before `endAt`, exactly at `endAt`, after `endAt`, and prohibition after doctor check-in.
- Patient appointment history pagination: defaults, valid query values and invalid boundaries.

These cases were added to the Vitest source files. The Vitest suite itself was not executed because packages could not be installed; see the actual verification section above.


## Additional focused test coverage added
- `server/src/modules/clinical/clinical-workflow.test.ts`: laboratory state transition direction and required result summary.
- `server/src/modules/schedules/schedule-date.test.ts`: impossible date rejection and inclusive 31-day range validation.
- `server/src/modules/schedules/schedule-availability.test.ts`: active schedule matching, paused schedules, wrong weekday, stale duration and invalid ranges.
- `server/src/modules/auth/auth.schemas.test.ts`: phone character/digit validation and optional clearing of phone.

## Latest execution results
- `node /mnt/data/carepoint-current/verify.cjs`: syntax transpilation and existing Paymob/status smoke assertions executed successfully (see final delivery report for exact count).
- Focused executable smoke checks against the pure clinical workflow and schedule helpers executed successfully.
- `npm install --ignore-scripts --no-audit --no-fund` was attempted again but timed out after 55 seconds.
- `tsc -p server/tsconfig.json --noEmit` could not perform a meaningful project type-check because runtime and type dependencies were unavailable (`TS2307` missing package/type declarations, plus follow-on implicit-any diagnostics). Do not treat that output as a valid passing or failing dependency-resolved build.
- Vitest, full server/client build, MongoDB integration tests and Paymob sandbox acceptance remain unverified.

### Frontend unit test baseline added
- `client/src/features/exports/exportCsv.test.ts` covers quoted fields, Unicode, commas, newlines, nullish values and spreadsheet formula-prefix neutralization.
- `client/package.json` now exposes `npm test` using Vitest, and the client CI job invokes it after the production build.
- The suite is not reported as passed because npm dependencies could not be installed in this environment.


## Latest verification snapshot
- TypeScript/TSX syntax transpilation: 78 source files, zero syntax diagnostics. This is syntax validation only, not a type-check or production build.
- Paymob/HMAC source smoke checks: 7 assertions passed.
- Appointment status source smoke checks: 3 assertions passed.
- CSV serializer smoke checks: 3 assertions passed.
- Clinical workflow/date/schedule consistency smoke checks: 14 assertions passed.
- Client/server Vitest suites were not executed because npm dependency installation timed out.
- Server `tsc --noEmit` was attempted but package/type modules were absent; diagnostic output is dependency-resolution noise and cannot be treated as a valid project type-check result.

- Appointment booking/cancellation/reschedule audit events, invoice creation, review submission and review moderation now share the transaction with their state changes; verify commit/rollback behavior in MongoDB replica-set integration tests.

Latest code snapshot after adding active-schedule checks, patient payment-history UI, and client CSV tests: 78 TS/TSX source files transpiled with 0 syntax diagnostics; 7 Paymob/HMAC, 3 appointment-status, 3 CSV, and 14 clinical/date/schedule helper smoke assertions passed. Four pure helper/serializer modules also passed strict TypeScript checking with the globally installed compiler. Full dependency-aware type-check, Vitest, builds and integration testing remain blocked by missing npm dependencies.
