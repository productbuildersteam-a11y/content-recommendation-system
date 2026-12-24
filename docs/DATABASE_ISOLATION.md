# Local verification

The shared MariaDB database uses port 3306. Only perform read-only diagnostics there. Fixture tests require an independent installation directory at .qa-13306/data under this repo and a loopback-only listener on port 13306. Ignore the older .cms-qa directory. Do not copy shared credentials, database files, or uploads. No fallback is allowed.

## PowerShell

Check listeners on 13306, 13000, 13001, 15000 and 8000. Do not start duplicate processes. Run commands from the project root. For a new directory only, initialize with mysql_install_db.exe from XAMPP using --datadir=C:/content-recommendation-system/.qa-13306/data --port=13306. Never initialize an existing directory.

Start the dedicated database in its own terminal.

~~~powershell
C:/xampp/mysql/bin/mysqld.exe --no-defaults --basedir=C:/xampp/mysql --datadir=C:/content-recommendation-system/.qa-13306/data --port=13306 '--bind-address=127.0.0.1' --console
~~~

Prepare with the test API stopped. This command verifies the listener and data directory, requires separate preconfigured local credentials, builds the backend and copies only project code and schema into the test workspace.

~~~powershell
npm.cmd run qa:prepare
npm.cmd run qa:backend
~~~

Run qa:admin and qa:frontend using npm.cmd run in separate terminals. Use npm.cmd run dev:ml only if the FastAPI service is absent. Avoid simultaneously serving the same Next.js build directories from another development instance.

Run npm.cmd test and then npm.cmd run test:admin, test:taxonomy, test:cms and test:rollback in sequence. These tests enforce the QA target. Admin tests require an empty test admin list. QA audit history is retained. Never remove permanent records to accommodate a test. Stop only QA services you started. Use npm.cmd run qa:stop-db after closing the test backend.

## Shared database recovery note

The original tbl_content_categories returns MariaDB 1932. The inaccessible table was retained. Only the affected installation has CMS_RECOVERED_CATEGORIES=1 in backend/.env. It uses tbl_content_categories_recovered for reads, writes, filtering and health checks. Reconstructed membership comes from the latest revision per content ID. Join-row creation times and auto-increment IDs are reconstructed. Fresh and QA installations use the original schema. Keep this flag until a verified database repair and data reconciliation. Never run the one-off cleanup script as a test.
## Permanent project database boundaries for every phase

Work only in content_recommendation_db. Verify SELECT DATABASE(), port, host, account and the intended data directory before writes. Use the project runtime identity wherever possible. For cleanup, first preview and back up every affected row including cascades and verify the backup against the locked rows. Use database-qualified table names in a transaction and restrict cleanup to specifically authorized, verified interrupted-run fixtures. Preserve permanent Super Admin ID 5. Report temporary privileged accounts and sessions before cleanup and obtain approval.

Never modify system grants, accounts, shared data files, XAMPP settings or port 3306. Never issue DROP DATABASE, DROP TABLE or TRUNCATE. Stop on conflicts, recovery needs or operations requiring changes outside the named database. Supersede any older bootstrap or account setup advice. No tests against the original database. Require the isolated .qa-13306/data instance on 127.0.0.1 port 13306 and verified backend 15000, admin 13001 and frontend 13000. Fail closed. ML stays on loopback 8000. Never touch the inaccessible original category table. Use mappingTable for relationships. Original deployments require CMS_RECOVERED_CATEGORIES=1. Fresh isolated schemas use the standard relationship. Never put third-party records on 3306 without explicit approval. Never run untrusted dataset code. No automatic publication, personalization or recommendation training.

See [Phase 6](PHASE_6_CHECKPOINT.md) for isolated reader endpoints, tables, grants and testing boundaries.
