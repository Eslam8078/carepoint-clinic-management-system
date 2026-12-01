# Production security audit
Implemented and tested: tenant isolation, short-lived access tokens, rotating httpOnly SameSite=Strict refresh cookie with reuse detection, CSRF header plus Origin check on cookie endpoints, session revocation on password change/reset, rate limits on login/register/reset, Paymob HMAC verification with replay protection, role escalation blocked on profile update, secrets only via env.
Open: zod advisory (server), no MFA, no email verification, lab files not in private storage, CI scanners unverified until first GitHub run.
