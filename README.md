# Carepoint — Clinic Management & Appointment Booking System

A full-stack graduation-project application built with React, TypeScript, Node.js, Express, and MongoDB. It follows the supplied proposal's scope: patient registration and booking, clinic/doctor/specialty information, doctor schedule management, conflict prevention, and an administrator dashboard. The proposal explicitly specifies a web system without AI; this implementation does not depend on AI features.

> **Project status:** advanced development/portfolio release. The booking and role-based API foundations plus initial admin data views are implemented. Do not use with real patient data or describe this as a certified clinical system until the release gates in `docs/security.md`, `docs/test-plan.md`, and `docs/deployment.md` are completed and independently verified.

## How the project works (plain English)

**The idea.** CarePoint is a website for clinics. Patients book appointments, doctors manage their visits, and the clinic admin runs the clinic. One installation can serve many clinics. Each clinic only ever sees its own data.

**The three parts.**

| Part | Folder | What it is |
|---|---|---|
| Website (frontend) | `client/` | React + TypeScript. Shows the screens and talks to the API. |
| API (backend) | `server/` | Node.js + Express + TypeScript. Holds all the rules and talks to the database. |
| Database | MongoDB | Stores users, clinics, doctors, slots, appointments, invoices and so on. |

**Folders you will touch most.**

- `server/src/modules/<feature>/` : one folder per feature (auth, appointments, schedules, clinical, payments, tenancy...). Each has a model (data shape), schemas (input rules), routes (URLs) and sometimes a service (the business logic).
- `server/src/middleware/authenticate.ts` : checks who is calling and which clinic they belong to.
- `server/src/test/` : tests that run the real API against a temporary database.
- `client/src/pages/` : screens. `client/src/components/` : reusable pieces. `client/src/layouts/` : sidebar and top bar.
- `client/src/lib/i18n.ts` and `ar.ts` : English and Arabic text. `tr('English text')` shows the Arabic text when the language is Arabic.
- `docs/` : detailed documents (architecture, security, API, testing, deployment).
- `.github/workflows/` : automatic checks that run on every push.

**What happens when a patient books an appointment.**

1. The patient opens the website and signs in. The API checks the password and returns a short-lived access token, plus a refresh cookie that renews it.
2. The patient picks a clinic, a doctor and a free time slot in the screen.
3. The website sends a request to the API with the token and the clinic id.
4. The API checks the token, checks that the user belongs to that clinic, then checks the input rules.
5. The booking service reserves the slot inside a database transaction. A unique index makes a double booking impossible even when two people click at the same moment.
6. The API saves the appointment, creates a notification, and answers. The website shows the result.

**Why it is safe.** Every query is filtered by clinic, so one clinic can never read another clinic's data (tests try this on purpose). Passwords are hashed. Input is validated. Login is rate limited. Secrets live in environment variables, never in the code.

**Run it.** Install Node 20+, then in `server/` run `npm ci` and `npm test`; in `client/` run `npm ci` and `npm test`. The tests need no database set up by hand. For a running copy, see "Run locally" below. A live demo check is available with `node scripts/smoke.mjs <site-url>`.

**How to explain it in an interview (30 seconds).** "CarePoint is a multi-clinic appointment system. React frontend, Express and MongoDB backend. The hard parts I handled are tenant isolation, so each clinic's data is separate, safe double-booking prevention with a transaction and a unique index, and secure login with short-lived tokens and refresh cookies. It supports English and Arabic with right-to-left layout. I tested it with 107 server tests and automated checks on GitHub."

**What is not built yet.** Password reset screen, two-step login (MFA), email verification, private lab file storage and browser end-to-end tests. They are listed honestly in `docs/FINAL_DELIVERY_REPORT.md`.

## Stack

- **Frontend:** React 18, TypeScript, Vite, React Router, Lucide icons, responsive CSS.
- **Backend:** Node.js 20+, Express 4, TypeScript, Zod validation, JWT authentication, bcrypt password hashing.
- **Database:** MongoDB 7+ with Mongoose; transactions require a replica set.
- **Operations:** Dockerfiles, Docker Compose, Nginx reverse proxy, health/readiness endpoint, graceful shutdown.

## Included capabilities

- Patient registration/login; authenticated profile editing for full name, phone and language; current-password-verified password changes with access-token invalidation.
- Doctor self-service professional profile editing for biography and consultation duration; specialty assignment remains administrator-managed.
- Role-based authorization for patient, doctor, and admin endpoints.
- Public doctor/specialty discovery and availability lookup.
- Doctor weekly schedules, overlap validation, and future slot generation for up to 31 days.
- Appointment booking guarded by conditional slot reservation, MongoDB transaction, and unique doctor/start-time index.
- Patient appointment history, cancellation with slot release, and rescheduling with atomic replacement-slot reservation.
- Doctor appointment list and controlled visit-status transitions.
- Doctor self-service professional profile and weekly schedule management (slot publication remains an administrator action).
- Admin dashboard aggregates, patient listing/search, doctor creation/update/status controls, specialty management, appointment listing/status controls, appointment filtering by status/date/search, and CSV exports for currently loaded records.
- Database-backed in-app notifications for booking, cancellation, rescheduling, and visit-status events, with unread counts and individual/bulk read actions.
- Optional Paymob Unified Checkout for patient invoices, with server-calculated balances, signed callbacks and idempotent invoice updates. Patient invoice views display successful payment history entries.
- Workspace command search (Ctrl/Cmd+K), animated page/card transitions, persistent dark/light mode, compact density, selectable accent color, and a reduced-motion setting.
- Input validation, rate limiting, Helmet, bounded request bodies, generic production errors, and database readiness endpoint.
- Paymob Unified Checkout integration with provider abstraction, HMAC-SHA512 callback verification, idempotent payment processing and invoice reconciliation.
- Architecture, schema, API, security, deployment, and verification documentation.

## Run locally

Requirements: Node.js 20+, npm, Docker Desktop.

1. Copy `server/.env.example` to `server/.env`; set a unique secret and administrator password.
2. Start a MongoDB replica set. The easiest full-stack path is the container deployment below. If running the API directly on your host, configure the replica-set member hostname so it resolves from the host.
3. Start MongoDB as a replica set reachable at the hostname in `MONGODB_URI`. For host-based development, use a local MongoDB replica set configured to advertise `127.0.0.1:27017`; the Docker Compose replica set advertises its internal service name for container networking.
4. In `server/`, run `npm install`, `npm run dev`.
5. In `client/`, run `npm install`, `npm run dev`.
6. In `server/`, run `npm run seed:admin` after configuring the environment.

API default: `http://localhost:4000/api/v1`; frontend default: `http://localhost:5173`.

## Run with Docker Compose

1. Copy `.env.docker.example` to `.env` in the repository root.
2. Replace every example secret/password and choose the real administrator email.
3. Run `docker compose up --build -d`.
4. Run `docker compose exec api node dist/seedAdmin.js` once to create the administrator.
5. Open `http://localhost:8080`. API requests are reverse-proxied through Nginx.

## Main API routes

| Method | Route | Access | Purpose |
|---|---|---|---|
| POST | `/api/v1/auth/register` | Public | Register patient |
| POST | `/api/v1/auth/login` | Public | Sign in |
| GET/PATCH | `/api/v1/auth/me` | Authenticated | Read/update own name, phone and preferred language |
| PATCH | `/api/v1/auth/me/password` | Authenticated | Change password after current-password verification; invalidates older access tokens |
| GET/PATCH | `/api/v1/doctors/me/profile` | Doctor | Read/update own biography and consultation duration |
| GET | `/api/v1/specialties` | Public | Active specialties |
| GET | `/api/v1/doctors` | Public | Active doctors, paginated |
| GET | `/api/v1/doctors/me/profile` | Doctor | Current professional profile |
| PATCH | `/api/v1/doctors/me/profile` | Doctor | Update biography and consultation duration |
| GET | `/api/v1/doctors/:id/availability?date=YYYY-MM-DD` | Public | Available slots |
| GET/POST | `/api/v1/schedules/doctors/:doctorId` | Doctor/Admin | View/add weekly schedule |
| PATCH | `/api/v1/schedules/:id` | Doctor/Admin | Update a weekly schedule block |
| POST | `/api/v1/schedules/doctors/:doctorId/generate-slots` | Admin | Generate future slots |
| POST | `/api/v1/appointments` | Patient | Book slot |
| GET | `/api/v1/appointments/my` | Patient | Own bookings |
| PATCH | `/api/v1/appointments/:id/cancel` | Patient | Cancel own future booking |
| PATCH | `/api/v1/appointments/:id/reschedule` | Patient | Move own future booking to an available slot |
| GET | `/api/v1/appointments/doctor/my` | Doctor | Doctor's appointments |
| PATCH | `/api/v1/appointments/:id/doctor-status` | Doctor | Advance visit status |
| GET | `/api/v1/admin/dashboard` | Admin | Dashboard aggregates |
| GET | `/api/v1/admin/reports/summary` | Admin | Live report summary |
| GET | `/api/v1/admin/manage/patients` | Admin | Patient search/list |
| GET/POST/PATCH | `/api/v1/admin/manage/doctors` | Admin | Doctor management |
| GET/POST/PATCH | `/api/v1/admin/manage/specialties` | Admin | Specialty management |
| PATCH | `/api/v1/admin/manage/appointments/:id/status` | Admin | Controlled appointment status |
| GET | `/api/v1/appointments/admin/all` | Admin | Filter appointments by status, date and name/email |
| GET | `/api/v1/notifications` | Authenticated user | List personal notifications and unread count |
| PATCH | `/api/v1/notifications/:id/read` | Authenticated user | Mark an owned notification as read |
| PATCH | `/api/v1/notifications/read-all` | Authenticated user | Mark personal notifications as read |
| GET | `/api/v1/health/ready` | Public | Readiness/database status |

See `docs/api.md` for details and response conventions.
See `docs/project-structure.md` for the folder map and conventions for adding new features.

### Configure Paymob (optional)

Set all six `PAYMOB_*` values in `server/.env` for local development, or in the root `.env` for Docker Compose. Use matching test-mode credentials first. `PAYMOB_NOTIFICATION_URL` must point to the publicly reachable HTTPS endpoint `https://your-api-domain/api/v1/webhooks/paymob`; `PAYMOB_REDIRECTION_URL` should point back to your frontend. If any Paymob setting is supplied, all six are required. Leave all six empty to keep online payments disabled. Never commit credentials.

The patient must have a phone number on their profile before checkout. Paymob callbacks, not the browser redirect, are the authority for invoice payment status. Local callback testing requires a temporary HTTPS tunnel to the API webhook. Do not use real payment credentials or real patient data in a development environment.

## Development commands

Server:
- `npm run dev`
- `npm run build`
- `npm test`
- `npm run seed:admin`
- `npm run seed:demo` (development only; requires `DEMO_PASSWORD` of 12+ characters; creates synthetic specialties/doctors/schedules/slots)

Client:
- `npm run dev`
- `npm run build`
- `npm run preview`

## Proposal alignment and planned extensions

The supplied proposal limits the expected outcomes to four main features: patient registration/booking, clinic information, doctor schedule management, and an admin dashboard. These are retained as the core scope. Added engineering work includes transaction-backed conflict prevention, paginated/searchable admin lists, explicit appointment status transitions, container deployment, readiness checks, security notes, and a release test plan. Multi-clinic SaaS tenancy is not implemented. Clinical records, prescriptions, laboratory orders, reviews and invoice/payment primitives exist, but they are not a complete certified electronic health record or a fully verified financial platform. Arabic language preference can be stored, but a complete translated RTL interface is not yet implemented.

## Latest project increment

Patient users can now reschedule a future confirmed appointment from their portal. The API reserves the replacement slot, releases the previous slot, updates the appointment, and links the replacement slot within one MongoDB transaction. If the replacement slot is no longer available or any consistency check fails, the transaction should abort rather than leave a half-updated booking. This flow still requires integration and concurrency testing against a replica-set MongoDB before production use.

## Verification status

The current environment could not reach `registry.npmjs.org` (`EAI_AGAIN`), so dependencies could not be installed and server tests/build plus client build have **not** been verified. A syntax-only transpilation of 71 TypeScript/TSX files completed with zero syntax diagnostics; this is not a type-check or production build. See `docs/test-plan.md` and `docs/next-steps.md` for the release gates still open.

## Admin workflows added in the latest development update

- Create doctor accounts and profiles from the admin dashboard.
- Activate/deactivate patient and doctor accounts.
- Manage specialties.
- Manage weekly schedules and generate appointment slots.
- Update appointment statuses through backend validation.
- View live reports.

These features still require full dependency installation, builds, automated tests, and end-to-end verification.

## Latest admin UI increment

The admin workspace now includes doctor creation, patient and doctor account activation controls, specialty management, doctor weekly schedule management, future slot generation, appointment status updates, and a database-backed reports view. These flows have been source-reviewed and syntax-transpiled, but they still need a dependency-backed build and database integration testing before being considered verified.

## Productivity and interface features in the latest update

- The appointments admin endpoint now accepts optional `status`, `from`, `to`, and `search` query parameters. The UI offers filters and CSV export for currently loaded results (up to 100 rows per request).
- A user-scoped notification center is available in the admin header and patient/doctor portal, backed by `Notification` documents and read-state endpoints. Notifications are best-effort and never replace appointment API state.
- Settings now persist theme (light/dark), compact layout, accent color, and reduced-motion preference in the current browser. The Ctrl/Cmd+K quick navigator provides keyboard-first access to workspace pages.
- Added page, card, table-row, login, command palette, and notification-menu animations. Reduced-motion preferences disable non-essential animation.

## Clinical operations

The API includes patient medical records, doctor-issued prescriptions, laboratory orders and results, invoices with partial payments, and an administrative audit history. Clinical records can only be created by a doctor for a completed appointment assigned to that doctor. Patients can read only their own clinical records, prescriptions, laboratory orders and invoices. Doctors are scoped to their own clinical records and orders. Invoice creation and payment recording are restricted to administrators.

The clinical API is available under `/api/v1/clinical`: `GET/POST /records`, `GET /records/:id`, `GET/POST /prescriptions`, `GET/POST /lab-orders`, `PATCH /lab-orders/:id/result`, `GET/POST /invoices`, `POST /invoices/:id/payments`, and administrator-only `GET /audit-logs`.

## Remaining production work

The current clinical release stores laboratory result links but does not provide a managed file-upload pipeline. Email delivery, appointment reminders, insurance workflows, multi-branch operations, and multi-tenant SaaS isolation are not included. Patient reviews are implemented with pending moderation; they still require broader automated workflow testing. Before production use, configure secure file storage, backups, retention policies, independent security review, comprehensive automated tests, and a verified deployment pipeline.


## Recent clinical workflow updates

- Patients can submit one rating for a completed appointment. Reviews remain pending until an administrator approves or rejects them.
- Public doctor listings include the average of approved reviews and the review count.
- Invoice creation is restricted to completed appointments and each appointment can have one invoice.
- Invoice payment updates use a conditional database update to prevent concurrent payments from exceeding the outstanding balance.

Reviews are not a substitute for a clinical quality or credentialing process. Email delivery, secure file storage, multi-clinic tenancy, and production deployment hardening remain separate implementation tasks.


The development demo seed also creates `patient.demo@example.com` with the same `DEMO_PASSWORD` used for the demo doctors, plus one completed sample visit with a sample medical record, prescription, lab request, and unpaid invoice. These are synthetic records for local testing only.

## Engineering quality and production readiness

The API now attaches a request ID to each response (`X-Request-Id`) and applies a dedicated rate limit to provider webhooks. The repository includes a GitHub Actions workflow for server/client build checks and tests, plus a release checklist in `docs/quality-and-release.md`.

Carepoint is currently a **single-clinic application**, not a multi-tenant SaaS product. Do not onboard multiple independent clinics on the same deployment until tenant identity is enforced end-to-end and cross-tenant isolation tests pass. Private medical-file storage, refund workflows, clinic subscriptions, branches, SMS/WhatsApp delivery, and appointment reminder workers remain planned work.

See `docs/architecture.md`, `docs/security.md`, and `docs/quality-and-release.md` before extending or deploying the application.


### Appointment history pagination

Patient appointment history accepts `page` and `limit` query parameters. The portal loads 50 records at a time and lets the user load older bookings; the API caps the page size at 100. Doctor appointment history retains its paginated endpoint and the same portal behavior.


## Additional consistency controls

- Booking, rescheduling and public availability revalidate generated slots against the doctor's currently active schedule windows. This prevents stale persisted slots from being exposed or accepted after schedule edits. Current times remain UTC-based; clinic timezone/DST support is not complete.
- Clinical creation and laboratory result changes are audited transactionally. Clinical list reads create redacted access events.
- Schedule generation rejects impossible calendar dates and ranges longer than 31 inclusive UTC dates.

## Current state (multi-tenant)
Carepoint is a multi-tenant clinic SaaS: users belong to clinics through memberships, and every clinical, billing and scheduling record is scoped by `clinicId`. See `docs/TENANT_ISOLATION.md`, `docs/DATABASE_MIGRATION.md`, `docs/PRODUCTION_OPERATIONS.md` and the verified status table in `docs/FINAL_DELIVERY_REPORT.md`.

```bash
cd server && npm ci && npm test      # needs internet once for the in-memory MongoDB binary
cd client && npm ci && npm test && npm run build
```
