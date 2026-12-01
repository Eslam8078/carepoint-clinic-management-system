# Production operations

Required env (see server/.env.example): MONGODB_URI (replica set required for transactions), JWT_SECRET (32+ chars), PAYMOB_* values, CLIENT_ORIGIN, SMTP_URL, MAIL_FROM, APP_ORIGIN.
- Health: `GET /api/v1/health`, readiness: `/api/v1/health/ready`.
- First platform admin: `ADMIN_EMAIL=... ADMIN_PASSWORD=... npm run seed:platform-admin`.
- Rotate JWT_SECRET to invalidate all access tokens; revoke refresh sessions by changing passwords or clearing RefreshSession.
- Backups: use mongodump on a schedule; test restore. Monitoring is not included.
