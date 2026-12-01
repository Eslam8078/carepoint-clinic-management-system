# API Documentation

The API is mounted under `/api/v1`. This inventory is based on router mounts and route source in the supplied repository; request/response details should be confirmed against `docs/openapi.yaml` and current route schemas before external publication.

| Prefix | Purpose | Authentication / roles |
|---|---|---|
| `GET /health` | Liveness response | Public |
| `GET /health/ready` | MongoDB readiness | Public |
| `/auth` | Register, login, current-user, own-profile update and password change | Public/authenticated as indicated below |
| `/specialties` | Public specialty discovery and admin management as routed | Route-specific |
| `/doctors` | Doctor discovery and profile operations | Route-specific |
| `/appointments` | Patient booking, paginated appointment history (`GET /my?page=1&limit=50`), cancellation/rescheduling and doctor workflows | Patient/doctor as defined by route |
| `/schedules` | Doctor schedule and slot generation | Authenticated doctor/admin as defined by route |
| `/notifications` | User notification listing/read state | Authenticated; user-scoped |
| `/clinical` | Medical records, prescriptions, lab orders, invoices, reviews and audit workflows | Patient/doctor/admin by operation |
| `/payments` | Checkout creation and payment status | Authenticated; invoice ownership checked |
| `/webhooks` | Paymob callback processing | Provider HMAC verification |
| `/admin/manage` | Administrative patient/doctor/specialty/appointment management | Admin |
| `/admin` | Reporting endpoints | Admin |

## Conventions
- JSON request/response bodies.
- Successful resources are commonly returned under `{ "data": ... }`.
- Errors use `{ "error": { "message": ..., "requestId": ... } }`.
- Zod validation failures return HTTP 400 with flattened details.
- Authentication failures return 401; authorization failures return 403 or a resource-safe 404 depending on route.
- Duplicate-key conflicts are mapped to HTTP 409.

## Authentication
The API issues JWTs after registration/login. The client currently stores the token in sessionStorage according to the existing security documentation. The API has account-wide access-token invalidation through `User.tokenVersion`: logout, password changes and patient/doctor account status changes increment this value, and authentication middleware rejects older tokens. This is not refresh-token rotation or per-device session management.

## Examples

```http
POST /api/v1/auth/login
Content-Type: application/json

{ "email": "patient@example.test", "password": "synthetic-demo-password" }
```

```http
POST /api/v1/appointments
Authorization: Bearer <access-token>
Content-Type: application/json

{ "timeSlotId": "<available-slot-id>", "reason": "General consultation" }
```

These examples illustrate request shape only. Replace IDs and credentials with isolated test fixtures; never use real patient data in examples.

For exact endpoint schemas, consult the route files under `server/src/modules/` and `docs/openapi.yaml`. Endpoint completeness and response examples remain a documentation verification task.


## Account profile and password endpoints

### `POST /api/v1/auth/logout` — authenticated any role

Increments the account token version and invalidates all previously issued access tokens. The browser also clears its session token locally.

### `PATCH /api/v1/auth/me` — authenticated any role

Allowed request fields only: `fullName` (2–100 chars), `phone` (up to 30 chars) and `preferredLanguage` (`ar` or `en`). At least one field is required. Email, role, permissions and account status are not accepted. The update is audited.

```json
{ "fullName": "Sample Patient", "phone": "+201000000000", "preferredLanguage": "en" }
```

### `PATCH /api/v1/auth/me/password` — authenticated any role

Requires `currentPassword` and `newPassword` (12–128 chars). The current password is verified before saving. A successful change increments the account token version, invalidating previously issued access tokens; the client signs the user out locally without repeating a logout request using the invalidated token.

```json
{ "currentPassword": "old-synthetic-password", "newPassword": "new-synthetic-password-123" }
```

### `GET/PATCH /api/v1/doctors/me/profile` — doctor only

Returns the authenticated doctor's profile. The patch accepts only `bio` and `consultationDurationMinutes`; specialties and account status remain administrator-managed.

### Doctor schedule management

Doctors can use `GET /api/v1/schedules/doctors/:doctorId`, `POST /api/v1/schedules/doctors/:doctorId` and `PATCH /api/v1/schedules/:id` for their own schedule only. The API verifies that the requested doctor/schedule belongs to the authenticated doctor. Only administrators can call `POST /api/v1/schedules/doctors/:doctorId/generate-slots`.


### Paginated appointment history

`GET /api/v1/appointments/my?page=1&limit=50` is patient-only. It returns the requested page under `data` and `page`, `limit`, `total` and `pages` under `meta`. `limit` must be from 1 to 100. The portal loads 50 at a time.
