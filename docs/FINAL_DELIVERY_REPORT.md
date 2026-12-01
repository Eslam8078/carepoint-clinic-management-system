# Carepoint final delivery report

Date: 2026-12-01. Every number below comes from a command run in the build sandbox (Node 22, npm 10, mongodb-memory-server replica set). Nothing here is claimed without a run.

## Verified commands

| Command | Result |
|---|---|
| server: `npx tsc --noEmit` | exit 0 |
| server: `npm run build` (tests excluded via tsconfig.build.json) | exit 0 |
| server: `npx vitest run` | 12 files, 107 tests passed |
| client: `npm run build` | exit 0 |
| client: `npm test` | 3 files, 12 tests passed (includes the Arabic coverage test) |
| server: `npm audit --omit=dev` | 0 vulnerabilities (zod upgraded to 4) |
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
| Frontend Arabic/English and RTL | Completed and verified | every `tr()` string has an Arabic entry (i18n.test.ts), RTL switch tested. Only the Arabic wording itself has not been reviewed by a native speaker |
| Platform admin UI (create/suspend clinics) | Completed and verified | client app.test.tsx; live deploy not yet click-tested in a browser |
| Password reset UI | Not implemented (planned) | API verified, no screen |
| Email verification | Not implemented (planned) | needs an email service |
| MFA | Not implemented (planned) | |
| Private lab file storage | Not implemented (planned) | needs file storage; result file URL is only hidden from patients' API responses |
| Browser E2E (Playwright) | Not implemented | replaced for now by `scripts/smoke.mjs`: 4 checks pass against the live site (web page, API health, anonymous 401, wrong password 401) |
| Docker images | Completed and verified (in CI) | GitHub Actions run 46659519054 on 71e8b4b: `docker build` of server and client both succeeded. Docker Compose itself was not run |
| GitHub Actions CI, CodeQL, gitleaks secret scan | Completed and verified | runs 46659519054 (CI) and 46659518858 (CodeQL) succeeded on 71e8b4b. Dependabot config present, no run seen yet |
| Backups / monitoring | Partially implemented | JSON backup in migration script only |

## Known risks
- Demo seed refuses production and needs DEMO_PASSWORD from the environment. No credentials are stored in the repository.
