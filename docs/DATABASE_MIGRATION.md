# Database migration (single clinic to multi-tenant)

Commands (server/): `npm run migrate -- backup|migrate|validate|rollback`. `migrate` refuses to run unless `MIGRATION_BACKUP_CONFIRMED=1`.

1. `backup` writes a JSON dump of affected collections.
2. `migrate` creates a default Clinic, memberships from existing users, and stamps `clinicId` on all tenant documents; drops legacy global unique indexes in favour of per-clinic ones.
3. `validate` checks no document is left without `clinicId` and memberships match roles.
4. `rollback` restores from the backup.

Tested on seeded legacy data in src/test/migration.int.test.ts (4 tests). It has not been run on real production data: take a Mongo-level backup (mongodump) first.
