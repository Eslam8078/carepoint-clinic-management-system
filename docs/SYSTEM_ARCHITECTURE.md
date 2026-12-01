# System Architecture

## Architectural style
Carepoint is a modular monolith. Domain capabilities are separated into Express routers, Mongoose models and service modules while sharing one deployable API and MongoDB database.

```mermaid
flowchart LR
  U[Patient / Doctor / Admin] --> C[React + TypeScript Client]
  C -->|HTTPS JSON API| A[Express + TypeScript API]
  A --> M[Auth / RBAC Middleware]
  M --> D[Domain Modules]
  D --> DB[(MongoDB)]
  D --> P[Paymob Hosted Checkout]
  A --> O[Request Context / Errors / Rate Limits]
```

## Frontend
- React 18 and TypeScript.
- Vite build tooling.
- React Router navigation.
- API access centralized in `client/src/api.ts`.
- Role portal, admin pages, notification center and clinical workspace components.
- Current UI has no declared frontend automated test script.

## Backend
- Express 4 and TypeScript.
- Mongoose persistence.
- Zod validation.
- JWT authentication and role middleware.
- Domain modules: auth, users, doctors, specialties, schedules, appointments, clinical, payments, notifications, management and reports.

## Database
MongoDB collections are represented by Mongoose models. Important relationships use ObjectId references. Transactions are used in appointment and payment flows; production-like verification requires a replica set.

## Security architecture
Authentication establishes a user identity and role. Authorization is enforced in route middleware and service queries. Current tenant model is single-clinic; no safe tenant context is established across all queries.

## Integration architecture
Paymob hosted checkout is isolated behind the payment module/provider adapter. Callback signature and transaction data are validated server-side. Live merchant acceptance remains unverified.

## Deployment architecture
Docker Compose runs the API, client/reverse proxy and MongoDB configuration. Environment examples are provided. Full clean deployment verification could not be completed because dependencies could not be installed in this environment.

## Key design decisions
- Keep a modular monolith rather than introduce microservices prematurely.
- Use transactions for multi-document invariants.
- Keep payment secrets server-side and use hosted checkout.
- Treat multi-tenancy as a schema/security migration, not a UI feature.
