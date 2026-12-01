# Quality and Release Process

## Release gates

A release must not be promoted to production until all of the following are true:

- Server TypeScript build and client production build pass.
- Unit and integration tests pass against a MongoDB replica set.
- Payment success, decline, duplicate webhook, mismatched amount, and expired checkout scenarios pass in Paymob test mode.
- Authorization tests cover patient, doctor, receptionist, and administrator access paths that exist in the release.
- A backup has been restored successfully in a non-production environment.
- Production secrets are injected by the deployment platform and are not stored in source control.
- HTTPS, allowed origins, health checks, logs, and monitoring are configured.

## CI

GitHub Actions runs server build/tests plus the client production build and client Vitest unit tests on pushes and pull requests. The repository currently does not include lockfiles, so CI uses `npm install`; committing reviewed `package-lock.json` files and switching CI to `npm ci` is recommended for reproducible builds.

## Operational checks

- `/api/v1/health` is a liveness endpoint.
- `/api/v1/health/ready` checks MongoDB connectivity and is intended for readiness probes.
- Every API response includes an `X-Request-Id` header. Use it to correlate a client report with server logs.
- MongoDB transactions require a replica set, including in staging and local Docker environments.

## Known release blockers

The current application is a single-clinic system. Multi-clinic SaaS must not be enabled by adding a `clinicId` field alone. It requires tenant identity in authentication, mandatory tenant scoping in every read/write path, compound indexes, tenant-aware background jobs, storage isolation, and cross-tenant authorization tests.

Medical attachments are not yet backed by a private object-storage service. Do not store medical documents in a public static directory. Implement private storage with signed, short-lived downloads and malware/content validation before accepting real patient files.

Refunds, recurring clinic subscriptions, branches, SMS/WhatsApp delivery, and automated appointment reminders are not production features yet. They require provider credentials, operational workflows, and end-to-end tests.
