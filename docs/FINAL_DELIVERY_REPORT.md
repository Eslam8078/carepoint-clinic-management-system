# Carepoint final delivery report

Date: 2026-12-01. Every number below comes from a command run in the build sandbox (Node 22, npm 10, mongodb-memory-server replica set). Nothing here is claimed without a run.

## Verified commands

| Command | Result |
|---|---|
| server: `npx tsc --noEmit` | exit 0 |
| server: `npm run build` (tests excluded via tsconfig.build.json) | exit 0 |
| server: `npx vitest run` | 12 files, 107 tests passed |
| client: `npm run build` | exit 0 |
| client: `npm test` | 2 files, 9 tests passed |
| server: `npm audit --omit=dev` | 1 high (zod DoS on oversized collections; fix needs zod 4 major upgrade, not applied) |
| client: `npm audit --omit=dev` | 0 vulnerabilities |

## Status table

| Area | Status | Evidence |
|---|---|---|
| Server build error (paymob.provider.ts TS2345) | Completed and verified | build exit 0 |
| Mongo index-name collision on PaymentAttempt | Completed and verified | tests create indexes |
| `PATCH /auth/me/password` always 404 | Completed and verified | auth.int.test.ts |
| Multi-tenant model (Clinic, ClinicBranch, ClinicMembership) | Completed and verified | tenant-isolation.int.test.ts (24 tests) |
| Tenant isolation on all clinical, billing, scheduling routes | Completed and verified | same tests, cross-clinic read/write/ID guessing |
| Appointment concurrency, cross-clinic double booking, cancellation window | Completed and verified | scheduling.int.test.ts |
| Clinic timezone, Cairo DST-aware slots | Completed and verified | timezone.test.ts, scheduling tests |
| Auth lifecycle: 15 min access token, rotating httpOnly refresh cookie, reuse detection, logout, CSRF header, password reset | Completed and verified | auth.int.test.ts (13 tests) |
| Paymob HMAC, forged/replayed/duplicate webhooks, idempotency | Completed and verified (against local test HMAC) | workflow-payments.int.test.ts |
| Paymob against the real sandbox | Blocked by external dependency | no sandbox credentials available |
| Single-clinic to multi-tenant migration (backup, migrate, validate, rollback) | Completed and verified on test data | migration.int.test.ts (4 tests); not run on any production data |
| Frontend: in-memory token, refresh on 401, clinic picker, role from membership | Completed and verified | client app.test.tsx |
| Frontend Arabic/English and RTL | Partially implemented | login and clinic picker translated, dir/lang switch tested. Dashboard and portal pages are still English only |
| Platform admin UI | Not implemented | API exists (`/api/v1/platform`), no UI |
| Password reset UI | Not implemented | API verified, no screen |
| Email verification | Not implemented | |
| MFA | Not implemented | |
| Private lab file storage | Not implemented | result file URL is only hidden from patients' API responses |
| Playwright E2E | Not implemented | |
| Docker images | Implemented but not verified | no Docker in the sandbox; CI job builds them |
| GitHub Actions CI, CodeQL, Dependabot, gitleaks | Implemented but not verified | not yet run on GitHub |
| Backups / monitoring | Partially implemented | JSON backup in migration script only |

## Known risks
- zod high advisory (server) is open; request body size is capped, so exposure is limited, but upgrade is recommended.
- Demo seed refuses production and needs DEMO_PASSWORD from the environment. No credentials are stored in the repository.
