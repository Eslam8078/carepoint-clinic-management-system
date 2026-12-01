# Deployment Guide

## Local development
1. Install a supported Node.js LTS release and MongoDB replica set.
2. Copy `server/.env.example` to `server/.env` and set a unique `JWT_SECRET` (at least 32 characters for development).
3. Set `MONGODB_URI` to the local replica-set URI.
4. Configure `client/.env.example` as required by the Vite API base URL.
5. Install dependencies independently in `server` and `client`.
6. Run `npm run dev` in each package.

## Docker
The repository includes `docker-compose.yml`, `.env.docker.example`, API/client Dockerfiles and `infra/mongo-init.js`. Review and populate environment values before running:
```bash
cp .env.docker.example .env
docker compose config
docker compose up --build
```
Do not commit the populated `.env` file. Confirm MongoDB replica-set initialization and API readiness before using transactional workflows.

## Production requirements
- Set `NODE_ENV=production`.
- Use unique high-entropy JWT and administrator secrets through a secret manager.
- Set exact allowed `CLIENT_ORIGIN`.
- Configure Paymob secrets only through deployment secrets; enable only after sandbox verification.
- Terminate TLS at a trusted reverse proxy/load balancer.
- Restrict database network access and enforce authentication.
- Use persistent encrypted backups and perform restore drills.
- Configure monitoring, alerting, log redaction and incident response.
- Keep synthetic data only until privacy/security review approves real data use.

## Verification caveat
The Docker workflow and production build were not executed in this audit environment because npm dependency installation was blocked by DNS/network access (`EAI_AGAIN`). Treat commands above as repository guidance, not as verified deployment evidence.
