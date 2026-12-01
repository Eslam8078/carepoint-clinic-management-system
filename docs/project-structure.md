# Carepoint source structure

This document explains where each responsibility belongs. New features should extend the relevant domain rather than growing the root `App.tsx`.

## Client (React + TypeScript)

| Path | Responsibility |
|---|---|
| `client/src/App.tsx` | Session restoration, login gate, and routing to the correct role workspace |
| `client/src/api.ts` | Shared API transport, auth header, and response error handling |
| `client/src/layouts/` | Authenticated page shell, sidebar navigation, top bar, route composition |
| `client/src/pages/admin/` | Admin dashboard, appointment/doctor/patient pages, shared resource table, schedules, specialties, reports |
| `client/src/pages/portal/` | Shared patient and doctor appointment portal |
| `client/src/pages/SettingsPage.tsx` | Appearance and accessibility preferences |
| `client/src/components/auth/` | Login and patient registration UI |
| `client/src/components/dashboard/` | Reusable dashboard widgets |
| `client/src/components/notifications/` | Reusable role-portal notification center |
| `client/src/features/exports/` | CSV export behavior and data-safety escaping |
| `client/src/lib/` | Small pure/general helpers and UI preference persistence |
| `client/src/types/` | Cross-feature TypeScript data contracts |
| `client/src/env.d.ts` | Vite environment variable types |
| `client/src/styles.css` | Global design tokens, shared components, responsive behavior, animation |

## Server (Express + TypeScript)

| Path | Responsibility |
|---|---|
| `server/src/server.ts` | Process startup, database connection, lifecycle handling |
| `server/src/app.ts` | Express middleware, route mounting, health checks, error boundary |
| `server/src/config/` | Environment configuration, DB connection and indexes |
| `server/src/middleware/` | Authentication, role enforcement, and per-request correlation IDs |
| `server/src/modules/auth/` | Registration, login, and user identity |
| `server/src/modules/appointments/` | Appointment model, slot reservation, lifecycle rules, booking services |
| `server/src/modules/payments/` | Payment orchestration, Paymob checkout adapter, callback verification, and payment-attempt persistence |
| `server/src/modules/doctors/` | Doctor discovery and availability |
| `server/src/modules/schedules/` | Weekly schedule management and slot generation |
| `server/src/modules/specialties/` | Specialty discovery and model |
| `server/src/modules/notifications/` | User-scoped notification persistence and read state |
| `server/src/modules/management/` | Admin data management operations |
| `server/src/modules/reports/` | Admin dashboard and reporting endpoints |
| `server/src/utils/` | HTTP errors and async handler helpers |

## Conventions for future work

1. Keep page-specific UI in a page file and reusable visual elements in `components/`.
2. Put shared request logic in the API client or a domain-specific service; avoid duplicating raw `fetch` calls.
3. Put shared data shapes in `types/`, but keep private implementation details local to a feature where possible.
4. Keep route mounting and application-wide middleware in `app.ts`; business rules belong in the relevant module service.
5. Add/update API docs and tests whenever a route or business rule changes.
6. Avoid a single file combining route definitions, persistence, validation, and business logic as the project grows.

## Validation note

This is a code-organization refactor intended to preserve current endpoints and UI behavior. Run the client/server builds and integration tests after installing dependencies before merging into a release.
