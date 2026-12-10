# Carepoint — Project Overview

## Problem statement
Clinic workflows often require patients and clinic staff to coordinate appointments, schedules and visit information across disconnected processes. This increases administrative effort and makes it harder to provide a consistent view of bookings and clinical follow-up.

## Proposed solution
Carepoint is a web-based clinic management application with role-specific experiences for patients, doctors and administrators. It uses a React client and an Express API backed by MongoDB. Its current repository is a **single-clinic educational release**; multi-clinic SaaS tenancy is a planned architectural extension, not a completed capability.

## Objectives
- Provide patient registration and appointment booking.
- Let doctors manage schedules and access assigned appointments.
- Support visit documentation, prescriptions and laboratory requests.
- Provide administrative management and reporting foundations.
- Protect user accounts and restrict access by role and resource ownership.
- Demonstrate transactional handling of appointment slots and payment updates.

## Scope evidenced in repository
- Authentication and role-aware API routes.
- Specialty and doctor discovery.
- Appointment booking, cancellation and rescheduling.
- Doctor schedules and slot generation.
- Medical records, prescriptions and lab orders.
- Invoices with balances and manual payment recording.
- Notifications, reviews/audit model foundations and admin reporting.
- Docker and CI configuration.

## Target users
- Patient: profile and appointment workflows, personal clinical/financial information.
- Doctor: own schedule, assigned appointments and related clinical workflows.
- Administrator: clinic-level operational management and oversight.

## Limitations
- Current release is single-clinic.
- UTC-based scheduling does not yet provide complete clinic-local timezone/DST handling.
- Payment provider configuration and live sandbox acceptance have not been verified in this audit.
- Clinical document storage, full frontend/E2E test coverage, backup restoration and production monitoring remain incomplete.
- The application is not represented as a certified EHR or as meeting any specific regulatory certification.
