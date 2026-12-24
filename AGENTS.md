# Working agreement

Read README.md and docs/PROJECT_ROADMAP.md first. Keep work inside this repository.
The two Next.js App Router sites call Express /api/v1. Express owns MariaDB and calls FastAPI.
Keep TypeScript strict, validate input with Zod, type Python interfaces and use settings for configuration.
Keep secrets out of public variables, logs and Git. Use parameterized SQL and additive migrations.
Keep diagnostics on loopback in development until access controls exist.
Run npm run lint and npm run build, then start development services and run npm test.
Get explicit phase approval before adding business logic, importing data, training or deploying.
Phase 2 uses backend/src/routes/admin.ts, the admin App Router and scripts/db.mjs.
Read docs/ADMIN_AUTHENTICATION.md, docs/API_REFERENCE.md and docs/DATABASE_SCHEMA.md before changes.
Preserve live role checks, origin checks, session revocation, transactional last-admin protection and audit history.
Keep migration and bootstrap secrets out of runtime and Git. Never run bootstrap tests against user accounts.
Phase 3 uses backend/src/routes/taxonomy.ts inside the authenticated transaction, admin/components/Masters.tsx and database/seeds/taxonomy.mjs. Read docs/CONTENT_TAXONOMY.md and docs/ML_FEATURE_SCHEMA.md before changes. Preserve stable IDs, inactive mappings and explicit grants. Use test:taxonomy for fixture checks. Never use the empty-database bootstrap tests against permanent admins. Phase 4 uses backend/src/routes/cms.ts, services/editorial.ts, services/library.ts and admin/components/CMS.tsx. Read docs/CONTENT_MANAGEMENT.md and docs/PUBLISHING_WORKFLOW.md. Apply the public visibility predicate to both records and files. Preserve transactional revisions, UTC scheduler locks and source-rights checks. Run CMS tests in an isolated environment. Never reset existing admin accounts or taxonomy data. Phase 5 was approved and is paused at the checkpoint in docs/PHASE_5_CHECKPOINT.md. Phase 6 requires separate approval.

## Permanent database isolation rules

- Treat XAMPP on port 3306 as the shared, persistent environment. Start with read-only inspection. Never run fixture suites, test migrations, test seeds, scheduler probes or test cleanup there. Do not change shared files, my.ini, ports or saved credentials. Report remaining fixtures and get explicit approval before any one-off cleanup. Preserve permanent administrators, user data and taxonomy.
- All automated database testing must use a dedicated loopback MariaDB on 127.0.0.1:13306 with its own project-local .qa-13306/data directory, separate credentials, backend process, browser target and upload directory. Never copy the original database or any live .env into tests. Verify @@port, @@datadir, schema and the API target before mutations. Fail closed on mismatches, unavailable isolation or occupied ports. Never fall back to 3306 or 3307.
- Check running services before launching. Stop only processes started for the current test. Do not apply the interrupted-run cleanup as part of testing. Phase 6 migration 005, seven scoped grants and activation were deployed on 3306 with one-time approval. Do not repeat deployment or change permissions. All tests remain isolated. Do not start Phase 7 or resume production processing without explicit approval.
Follow docs/DATABASE_ISOLATION.md for all test runs. Respect CMS_RECOVERED_CATEGORIES in the shared workspace. Keep the inaccessible original table and backups until explicitly authorized otherwise.

## Permanent project database boundaries for every phase

Work only in content_recommendation_db. Verify SELECT DATABASE(), port, host, account and the intended data directory before writes. Use the project runtime identity wherever possible. For cleanup, first preview and back up every affected row including cascades and verify the backup against the locked rows. Use database-qualified table names in a transaction and restrict cleanup to specifically authorized, verified interrupted-run fixtures. Preserve permanent Super Admin ID 5. Report temporary privileged accounts and sessions before cleanup and obtain approval.

Never modify system grants, accounts, shared data files, XAMPP settings or port 3306. Never issue DROP DATABASE, DROP TABLE or TRUNCATE. Stop on conflicts, recovery needs or operations requiring changes outside the named database. Supersede any older bootstrap or account setup advice. No tests against the original database. Require the isolated .qa-13306/data instance on 127.0.0.1 port 13306 and verified backend 15000, admin 13001 and frontend 13000. Fail closed. ML stays on loopback 8000. Never touch the inaccessible original category table. Use mappingTable for relationships. Original deployments require CMS_RECOVERED_CATEGORIES=1. Fresh isolated schemas use the standard relationship. Never put third-party records on 3306 without explicit approval. Never run untrusted dataset code. No automatic publication, personalization or recommendation training.
