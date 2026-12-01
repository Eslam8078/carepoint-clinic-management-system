# Software Requirements Specification (SRS)

## 1. Purpose and scope
This document describes the repository's intended and observed scope for Carepoint. The implementation is a single-clinic educational system. Multi-tenant SaaS is a future migration.

## 2. Actors
- Visitor: browse public doctor/specialty information.
- Patient: register, authenticate, manage own account and bookings, view own clinical/billing data.
- Doctor: manage own schedule and appointments; access records linked to own clinical work.
- Admin: manage clinic users, specialties, schedules, appointments, clinical administration and reports.

## 3. Functional requirements

| ID | Requirement | Current evidence/status |
|---|---|---|
| FR-01 | Patient registration and login | Implemented in auth module; lifecycle hardening remains |
| FR-02 | Role-aware API authorization | Implemented middleware; full matrix tests incomplete |
| FR-03 | Public specialty/doctor discovery | Implemented routes |
| FR-04 | Doctor schedule CRUD and slot generation | Implemented routes/UI; timezone limitation |
| FR-05 | Patient appointment booking | Implemented with transaction-backed slot reservation |
| FR-06 | Patient cancellation/rescheduling | Implemented in service; integration tests required |
| FR-07 | Doctor appointment workflow | Implemented controlled status transitions |
| FR-08 | Medical record creation and viewing | Implemented routes; access tests incomplete |
| FR-09 | Prescriptions and lab requests/results | Implemented core models/routes |
| FR-10 | Invoice and payment workflows | Implemented core invoice and Paymob adapter; provider verification pending |
| FR-11 | In-app notifications | Implemented service/routes |
| FR-12 | Reviews and moderation | Schema exists; full workflow verification required |
| FR-13 | Admin reporting and audit views | Implemented foundations; audit coverage partial |
| FR-14 | Multiple independent clinic tenants | Not implemented; explicitly out of current release scope |

## 4. Non-functional requirements
- Security: password hashing, authentication, role and object-level authorization.
- Integrity: transactional booking/payment operations where supported by MongoDB deployment.
- Reliability: clear errors, readiness endpoint and reproducible setup.
- Performance: pagination on administrative list endpoints and database indexes for common lookups.
- Usability: responsive React interface; complete accessibility and localization verification remains.
- Maintainability: TypeScript modular monolith with domain-oriented modules.
- Privacy: synthetic demo data only; no real patient data before security/operational review.

## 5. Business rules
- A patient can book only an available future slot.
- A slot can be reserved by one appointment.
- Cancellation and rescheduling must release/reserve slots atomically.
- Doctors must only operate on their own appointments and associated clinical records.
- A medical record is associated with a completed appointment.
- Invoice creation is associated with a completed appointment and unique appointment invoice.
- A browser redirect is not proof of payment; verified provider callback is required.
- Review eligibility and moderation must be enforced server-side.

## 6. Constraints and assumptions
- MongoDB replica-set capability is required for multi-document transactions.
- Paymob merchant credentials and reachable HTTPS callbacks are external prerequisites.
- Current schedule logic is UTC-based.
- Current deployment model is single-clinic.
