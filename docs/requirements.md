# Requirements and Scope

## Problem
Patients need a convenient way to discover clinic services and book available appointment times. Clinic staff need a consistent view of doctor schedules and bookings.

## Core requirements (proposal-aligned)
1. Patients can register and sign in securely.
2. Visitors can browse clinic specialties, doctors, services, and availability.
3. Patients can book, review, and cancel appointments.
4. Doctors' working schedules are represented in the system.
5. Administrators can manage clinic data and oversee appointments.
6. The system must prevent duplicate booking of the same slot.
7. Patient information must only be available to authorised users.

## Stretch requirements
- Dashboard analytics and reports.
- In-app notifications.
- Audit events for sensitive actions.
- Basic visit records.
- Arabic/English interface.
- Multi-clinic tenancy (requires additional tenant-scoping work and tests before production).

## Out of scope for the first month
- AI diagnosis or clinical recommendations.
- Payments and insurance claims.
- SMS/WhatsApp integrations.
- Electronic prescribing intended for real-world clinical use.
- Production deployment with real patient data before security and privacy review.

## User roles
- Patient: manage own bookings and profile.
- Doctor: view assigned appointments and authorised patient information.
- Admin: manage clinic users and configuration.

## Non-functional requirements
- Responsive UI.
- Validated inputs and predictable error responses.
- Role-based access checks on the server.
- No plaintext passwords.
- Synthetic data for demonstrations.
- Reproducible setup documented in README.
