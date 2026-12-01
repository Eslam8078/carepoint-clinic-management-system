# Carepoint — Multi-Clinic Tenant Migration Plan

## Current state

The supplied application is single-clinic. There is no `Clinic` or `ClinicMembership` model, no tenant context in authentication, and no consistent tenant filter in repositories or route handlers. `Doctor.clinicId` exists as an optional reference, but it is not a tenant boundary and must not be treated as one. No production multi-clinic data migration has been performed.

## Decisions required before implementation

1. **Tenant ownership:** Is a patient owned by one clinic, or can the same patient account belong to multiple clinics?
2. **Administrative roles:** Is there a platform operator distinct from a clinic administrator?
3. **Doctor membership:** Can a doctor work at multiple clinics with different schedules, fees and specialties?
4. **Appointments:** Are appointment slots and appointments always owned by exactly one clinic branch?
5. **Data portability:** What happens to medical records and invoices if a patient leaves a clinic?
6. **Billing:** Are subscriptions billed per clinic, per branch, or per active provider?
7. **Files and notifications:** Are attachments and notifications clinic-scoped, patient-scoped, or both?

These are product/data-governance decisions, not safe assumptions to infer from the existing schema.

## Proposed target model

- `Clinic`: tenant identity, status, display name, timezone, operational settings.
- `ClinicMembership`: user, clinic, membership role, status, joined/ended timestamps. This supports patient/doctor membership without duplicating login identities.
- `ClinicBranch` (optional): clinic-owned branch/location with its own local address and schedule settings.
- `DoctorClinicProfile`: clinic-specific specialty assignments, consultation fee, duration and acceptance status if doctors can work across clinics.
- Tenant-owned operational documents carry a required immutable `clinicId`: schedules, slots, appointments, medical records, prescriptions, lab orders, invoices, payment attempts, reviews, clinic notifications and tenant audit events.

A platform-level administrator must be modeled separately from a clinic administrator. A generic `admin` role must not silently grant access to all tenant data after migration.

## Migration sequence

### Stage 0 — Inventory and backup
- Freeze the current single-clinic schema as the migration baseline.
- Take a verified backup and restore it into a staging replica set.
- Export counts and relationship checks for every collection.
- Decide patient/doctor multi-membership rules and retention policy.

### Stage 1 — Introduce tenant identity
- Create the default Clinic record representing the existing clinic.
- Create memberships for every existing patient, doctor and administrator according to the approved role model.
- Add required `clinicId` fields to operational records and backfill existing records to the default clinic.
- Resolve doctor clinic ownership from explicit approved mapping; do not infer it from user IDs or specialty IDs.
- Validate that every appointment, slot, schedule, clinical record, invoice, payment attempt, review and notification resolves to one clinic.

### Stage 2 — Authentication and request context
- Resolve selected clinic membership after authentication.
- Include tenant context in the server-side request identity; never accept a trusted `clinicId` from an arbitrary request body or query string.
- Enforce active membership and role permissions on every tenant-scoped request.
- Add platform-admin-only operations with explicit, audited tenant selection.

### Stage 3 — Centralized data access
- Require tenant scope in repository/service functions for tenant-owned models.
- Scope `find`, `findOne`, `findById`, update, delete, aggregate, populate, bulkWrite and transaction operations.
- Ensure nested references are checked against the same tenant before use.
- Scope notification delivery, exports, reports, scheduled jobs and file storage paths.

### Stage 4 — Indexes and constraints
- Replace global unique constraints where business rules are tenant-local with compound indexes such as `{ clinicId, doctorId, startAt }` or `{ clinicId, invoiceNumber }`.
- Keep global identity uniqueness only where product policy requires it (for example, email on User).
- Add required tenant fields and validation so new records cannot be created without a tenant.
- Review unique-index migration conflicts before dropping any existing index.

### Stage 5 — Verification and rollout
- Add cross-tenant negative tests for every role and resource type.
- Add tests for guessed IDs, aggregate pipelines, populate references, CSV exports, notifications, payment callbacks and file downloads.
- Run data consistency checks and compare collection counts before/after migration.
- Deploy behind a feature flag to staging, perform a restore rehearsal, and only then enable tenant onboarding.

## Mandatory acceptance criteria

- No tenant-scoped query can execute without a verified tenant context, except explicit platform-operator workflows.
- A user cannot access another clinic's patients, doctors, appointments, schedules, medical records, prescriptions, lab orders, invoices, payment attempts, reports, notifications, reviews or files.
- A doctor with multiple clinic memberships can access only the selected clinic's patients and records.
- A clinic administrator cannot read or modify another clinic's resources even by supplying valid object IDs.
- Aggregations, exports, populated references, background jobs and webhook reconciliation are tenant-safe.
- Tenant ownership is immutable through ordinary user-facing update endpoints.
- Integration tests run against a MongoDB replica set with synthetic fixtures and prove isolation in both directions.

## Current status

**Not implemented.** The migration must not begin until the product decisions above are approved and a staging backup/restore environment is available. The current project must continue to be described as single-clinic.
