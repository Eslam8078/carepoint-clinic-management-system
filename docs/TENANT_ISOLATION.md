# Tenant isolation

Model: User (global account) -> ClinicMembership (one role per user per clinic) -> Clinic -> ClinicBranch.

```mermaid
erDiagram
  USER ||--o{ CLINIC_MEMBERSHIP : has
  CLINIC ||--o{ CLINIC_MEMBERSHIP : has
  CLINIC ||--o{ CLINIC_BRANCH : has
  CLINIC ||--o{ APPOINTMENT : owns
  CLINIC ||--o{ INVOICE : owns
```

Rules enforced in code (server/src/middleware/authenticate.ts):
1. \`authenticate\` verifies the access token and its session.
2. \`requireTenant\` resolves the clinic from the \`X-Clinic-Id\` header (or the user's only membership) and checks an active membership. The role used for authorization is the membership role, not a global field.
3. Every tenant collection carries \`clinicId\`; every query and write filters on it. Uniques (invoice number, specialty name) are per clinic.
4. The slot unique index (doctorId, startAt) prevents a doctor being double booked across clinics.
5. Platform routes need \`isPlatformAdmin\`.

Verified by server/src/test/tenant-isolation.int.test.ts (24 tests): cross-clinic reads, updates, ID guessing, role escalation, header spoofing.
