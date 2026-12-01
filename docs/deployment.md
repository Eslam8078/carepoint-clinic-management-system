# Deployment and operations

## Local development

1. Install Node.js 20+ and Docker Desktop.
2. Copy `server/.env.example` to `server/.env` and replace the JWT secret and administrator password.
3. Start MongoDB as a replica set: `docker compose up -d mongo` (the project uses MongoDB transactions for booking consistency).
4. Install dependencies and start the API in `server/`, then the client in `client/`.
5. Create the first admin with `npm run seed:admin` from `server/`.

For local API development with the Compose replica-set hostname, use the Compose deployment below instead, or configure the local replica set to advertise `localhost:27017`.

## Container deployment

1. Copy `.env.docker.example` to `.env` in the repository root.
2. Set unique values for `JWT_SECRET` (48+ random characters), `ADMIN_EMAIL`, and `ADMIN_PASSWORD` (16+ characters). Never commit `.env`.
3. Run `docker compose up --build -d`.
4. Visit `http://localhost:8080`; API requests are reverse-proxied through Nginx.
5. Create the administrator using `docker compose exec api node dist/seedAdmin.js`.

The API creates declared indexes at startup before accepting traffic; `npm run db:indexes` is also available for a controlled manual run. The compose file is a single-host demonstration baseline, not a complete high-availability deployment. Before public production use, add TLS at a trusted reverse proxy, managed secrets, off-host encrypted backups and restore drills, alerting, centralized log retention, dependency scanning, and a documented incident-response process.

## Required production controls

- Use a unique, randomly generated JWT secret and rotate it under a documented process.
- Set `CLIENT_ORIGIN` to the exact HTTPS origin; do not use a wildcard.
- Use a managed MongoDB replica set with authentication, private networking, encryption at rest, and least-privilege credentials.
- Disable automatic index creation in production; deploy reviewed index migrations before release.
- Use synthetic records in demos and assessments. Do not store real patient data until applicable privacy, consent, retention, and legal requirements have been reviewed.
- Test backup restoration and transaction behavior against the actual deployment environment.

## Synthetic demo data

In a non-production environment, set `DEMO_PASSWORD` to a unique password of at least 12 characters and run `npm run seed:demo` from `server/`. It creates synthetic specialties, demo doctor accounts, weekday schedules, and future slots. The command intentionally refuses to run when `NODE_ENV=production`; do not use the demo password for real accounts.
