# Future Enhancements

Prioritized roadmap based on repository gaps:

1. **Tenant-safe SaaS migration:** clinic and membership models, tenant context, query enforcement, compound indexes and cross-tenant tests.
2. **Authentication lifecycle:** refresh-token rotation/revocation, password reset, email verification, MFA and session management.
3. **Clinic-local scheduling:** IANA timezone support, daylight-saving edge cases, holidays and configurable cancellation windows.
4. **Clinical file management:** private object storage, safe uploads, authorized downloads and file audit trail.
5. **Quality automation:** API integration tests, frontend component tests, Playwright E2E, concurrency and failure-injection tests.
6. **Operational readiness:** monitoring, alerting, backup/restore drills, retention/deletion policy and incident runbooks.
7. **Localization/accessibility:** complete Arabic/English translations, RTL review, keyboard and screen-reader testing.
8. **Payment operations:** sandbox acceptance suite, reconciliation dashboard, refund lifecycle and webhook monitoring.
9. **Product maturity:** configurable branches, clinic settings, staff permissions and subscription/billing management only after tenancy is safe.


## Recently implemented account workflows

Self-service name/phone/language updates, current-password-verified password changes with token-version invalidation, doctor professional profile editing, and doctor-owned weekly schedule management have been added. Email verification, password recovery, MFA, refresh-token rotation and secure-cookie migration remain future security work.
