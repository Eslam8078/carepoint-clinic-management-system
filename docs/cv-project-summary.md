# CV / portfolio summary (use only after you can explain and demonstrate it)

## Project title
**Carepoint — Clinic Management & Appointment Booking System**

## Resume bullets
- Built a full-stack clinic appointment management platform using React, TypeScript, Node.js, Express, and MongoDB, with role-based workflows for patients, doctors, and administrators.
- Implemented race-condition-aware appointment booking with conditional slot reservation, MongoDB transactions, and unique indexes to prevent duplicate bookings.
- Designed doctor schedule management, bounded future slot generation, cancellation/slot release, and explicit appointment status transitions with ownership checks.
- Added API validation with Zod, bcrypt password hashing, JWT authorization, rate limiting, Helmet security headers, Docker Compose, Nginx reverse proxy, and health/readiness endpoints.
- Documented the architecture, data relationships, API contracts, security limitations, deployment process, and release verification checklist.

## Interview talking points
- Explain why the booking write is transactional and why the unique index is a second line of defense.
- Explain the difference between authentication, role authorization, and object-level ownership checks.
- Explain why MongoDB transactions require a replica set and how the container setup provides one.
- Discuss limitations honestly: UTC-only schedule generation, current token storage, incomplete E2E/integration verification, and the need for security/privacy review before real patient data.

Do not claim production deployment, regulatory compliance, zero vulnerabilities, or passing test/build checks unless those have actually been completed and recorded.
