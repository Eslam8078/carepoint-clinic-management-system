# Database Design

This document summarizes the collections visible in the supplied source. Field details should be checked against each Mongoose schema when making schema changes.

## Collections and principal relationships

| Collection / model | Main fields and relationships | Notes |
|---|---|---|
| User | fullName, email, passwordHash, phone, role, isActive, tokenVersion, preferredLanguage | Patient, doctor-login and admin identity |
| Doctor | userId → User, specialtyIds → Specialty, bio, consultationDurationMinutes, consultationFee, isAcceptingAppointments | Professional profile |
| Specialty | name, description, isActive | Discovery and doctor categorization |
| Schedule | doctor reference, weekly working hours and active state | Doctor schedule blocks |
| TimeSlot | doctorId, startAt, endAt, status, appointmentId | Atomic availability reservation |
| Appointment | patientId → User, doctorId → Doctor, timeSlotId → TimeSlot, startAt, endAt, status | Booking lifecycle |
| MedicalRecord | patientId, doctorId, appointmentId, diagnosis, symptoms, notes, allergies, vitals | Unique appointment relationship |
| Prescription | patientId, doctorId, medicalRecordId, items, status | Medication instructions |
| LabOrder | patientId, doctorId, medicalRecordId, tests, status, resultSummary, resultFileUrl | File handling needs hardening |
| Invoice | patientId, appointmentId, invoiceNumber, items, subtotal, discount, total, paidAmount, status, payments | Unique appointment invoice |
| PaymentAttempt | invoice/patient/provider order/transaction/status/amount/currency | Paymob attempt lifecycle |
| Notification | recipient and notification content/read state | User-scoped access |
| DoctorReview | patientId, doctorId, appointmentId, rating, comment, moderation status | Unique appointment review |
| AuditLog | actorId, action, resource, resourceId, patientId, details, ipAddress | Coverage and immutability need review |

## Relationship diagram

```mermaid
erDiagram
  USER ||--o{ APPOINTMENT : books
  DOCTOR ||--o{ APPOINTMENT : receives
  DOCTOR ||--o{ SCHEDULE : owns
  DOCTOR ||--o{ TIMESLOT : publishes
  TIMESLOT ||--o| APPOINTMENT : reserved_for
  APPOINTMENT ||--o| MEDICAL_RECORD : documents
  MEDICAL_RECORD ||--o{ PRESCRIPTION : issues
  MEDICAL_RECORD ||--o{ LAB_ORDER : requests
  APPOINTMENT ||--o| INVOICE : billed_by
  INVOICE ||--o{ PAYMENT_ATTEMPT : paid_through
  USER ||--o{ NOTIFICATION : receives
  APPOINTMENT ||--o| DOCTOR_REVIEW : reviewed_by
```

## Indexes and constraints
- User email uniqueness is relied upon by registration/admin creation.
- Appointment indexes support patient history and doctor/time/status lookups.
- MedicalRecord appointmentId is unique.
- Invoice appointmentId and invoiceNumber are unique.
- DoctorReview appointmentId is unique.
- Slot reservation uses a conditional update (`status: available`) within a transaction.
- Payment attempts use uniqueness/conditional state constraints described in existing security documentation.

## Tenant isolation
There is no complete clinic tenant key/context in the current release. Do not deploy this schema as a multi-tenant SaaS database. A future migration needs Clinic, ClinicMembership, tenant ownership on all tenant data, tenant-aware compound indexes and cross-tenant access tests.


`tokenVersion` is an integer used for access-token invalidation. Tokens include the version at issue time; authentication rejects a token after the stored version changes. Password changes increment this field. Existing records without the field are treated as version zero by the authentication middleware.
