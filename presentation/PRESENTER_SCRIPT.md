# Carepoint Graduation Presentation — Presenter Script

## Slide 1: Carepoint
**On slide:** Clinic Management System | Graduation Project

**Presenter notes:** Introduce the team and explain that Carepoint is a web-based clinic workflow system. State the current scope honestly: a single-clinic educational release.

## Slide 2: Project Introduction
**On slide:** A role-based web platform for clinic workflows

**Presenter notes:** Explain how patients, doctors and administrators interact through one application backed by a central API and database.

## Slide 3: Problem Statement
**On slide:** Fragmented booking and clinic coordination / Limited visibility across visit workflows / Manual follow-up creates avoidable effort

**Presenter notes:** Describe the workflow problem the project targets. Avoid claiming measured time savings.

## Slide 4: Proposed Solution
**On slide:** Patient portal / Doctor workspace / Administrative management / Connected appointment and visit data

**Presenter notes:** Walk through the three roles and explain how shared data supports a more consistent workflow.

## Slide 5: Project Objectives
**On slide:** Simplify appointment booking / Support doctor schedules / Organize visit documentation / Protect user and clinical data

**Presenter notes:** Connect each objective to a concrete feature in the repository.

## Slide 6: Users and Roles
**On slide:** Patient — own profile and bookings / Doctor — own schedule and assigned visits / Admin — clinic operations and oversight

**Presenter notes:** Explain role-based access and emphasize that role checks must be paired with object ownership checks.

## Slide 7: Main Features
**On slide:** Authentication and role access / Doctor/specialty discovery / Appointments and schedules / Clinical records and prescriptions / Lab orders, invoices and notifications

**Presenter notes:** Mention only features present in source; note that completeness and end-to-end verification are still in progress.

## Slide 8: System Architecture
**On slide:** React + TypeScript client / Express + TypeScript API / MongoDB persistence / Paymob hosted checkout adapter

**Presenter notes:** Describe the modular monolith and why it is appropriate for the current project scale.

## Slide 9: Technology Stack
**On slide:** React 18 • TypeScript • Vite / Node.js • Express • Mongoose / MongoDB • Docker • Vitest

**Presenter notes:** Briefly justify the stack and avoid suggesting that the stack alone guarantees security or scalability.

## Slide 10: Database Design
**On slide:** Users, doctors, specialties / Schedules, slots, appointments / Medical records, prescriptions, labs / Invoices, payment attempts, notifications

**Presenter notes:** Explain document references and the importance of indexes and validation.

## Slide 11: Entity Relationships
**On slide:** User books appointment / Doctor receives appointment / Appointment may create a medical record / Visit may create invoice and review

**Presenter notes:** Use the diagram as a conceptual view; explain that actual schemas and constraints are authoritative.

## Slide 12: Use Case View
**On slide:** Patient: discover, book, view / Doctor: schedule, attend, document / Admin: manage and report

**Presenter notes:** Explain the role boundaries and how server-side authorization protects use cases.

## Slide 13: Patient Workflow
**On slide:** Register → Sign in → Find doctor / Choose slot → Book appointment / View visit information

**Presenter notes:** Walk through a normal patient journey. Distinguish implemented APIs from workflows still requiring E2E tests.

## Slide 14: Doctor Workflow
**On slide:** Manage availability / Review assigned appointments / Complete visit / Create record, prescription or lab request

**Presenter notes:** Explain that doctors should only access records connected to their authorized work.

## Slide 15: Administrator Workflow
**On slide:** Manage doctors and specialties / Manage appointments and schedules / Review reports and audit information

**Presenter notes:** Show administrative scope and mention that more complete forms and audit coverage remain work items.

## Slide 16: Appointment Booking
**On slide:** Check future availability / Conditionally reserve slot / Create appointment in transaction / Rollback on failure

**Presenter notes:** Explain conditional update and transaction. State that concurrency acceptance testing remains required.

## Slide 17: Security Architecture
**On slide:** bcrypt password hashing / JWT authentication and role checks / Zod input validation / Helmet, CORS and rate limits / Object-level authorization

**Presenter notes:** Explain defense in depth. Be transparent about token lifecycle, tenant isolation and remaining hardening.

## Slide 18: Payment Integration
**On slide:** Server creates hosted checkout / Provider sends signed callback / HMAC and transaction details verified / Invoice updated transactionally

**Presenter notes:** Explain why frontend redirect is not proof of payment. State that merchant sandbox verification is pending.

## Slide 19: Testing Strategy
**On slide:** Unit and service tests / API integration tests / Frontend component tests / End-to-end and negative access tests

**Presenter notes:** Show the intended layers and point out that current automated coverage is limited.

## Slide 20: Test Results
**On slide:** Existing tests: appointment service, Paymob provider / Build/test execution: not verified in this environment / Replica-set and sandbox checks pending

**Presenter notes:** Do not invent pass rates. Explain the dependency installation timeout and what must be rerun in CI.

## Slide 21: System Screenshots
**On slide:** Insert genuine patient, doctor and admin screenshots / Use synthetic demo accounts only

**Presenter notes:** Replace this guidance with real screenshots from the running application. Do not use mock UI images as evidence.

## Slide 22: Challenges and Solutions
**On slide:** Preventing slot conflicts / Protecting clinical resources / Handling asynchronous payment callbacks / Keeping modules maintainable

**Presenter notes:** Explain the engineering decisions and trade-offs, not just the tools.

## Slide 23: Project Limitations
**On slide:** Single-clinic release / UTC-oriented scheduling / Incomplete E2E coverage / Payment sandbox not verified / Operational controls pending

**Presenter notes:** Be direct about limitations. This demonstrates engineering judgment rather than weakening the defense.

## Slide 24: Future Enhancements
**On slide:** Tenant-safe SaaS migration / Timezone/DST support / Secure clinical file storage / MFA and account recovery / Monitoring and backup drills

**Presenter notes:** Prioritize tenant isolation and security before adding infrastructure or optional features.

## Slide 25: Conclusion
**On slide:** Carepoint connects clinic workflows / Security and data integrity guide the design / Further verification is required before production

**Presenter notes:** Summarize what is implemented and what remains. Avoid production-ready or compliance claims.

## Slide 26: Q&A
**On slide:** Thank you / Questions?

**Presenter notes:** Invite questions. Be prepared to explain the modular monolith, transaction boundaries, tenant limitation and test evidence.
