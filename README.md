# Content Recommendation System

A foundation for personalized discovery across professional interests. Phase 4 adds editorial content, media and source management to authenticated administration and taxonomy. Phase 5 adds controlled ingestion and draft review. Personalization and model training remain out of scope.

## Architecture

- frontend and admin are separate Next.js App Router sites with React, TypeScript, Tailwind and Lucide. The portal verifies identity on the server and loads management data from Express.
- backend/src contains the Express API, environment validation and service checks. Only this service uses mysql2 and calls the ML API.
- ml-service/app contains FastAPI routes and Pydantic settings. algorithms, training, preprocessing, evaluation and models are reserved for later work.
- database holds schema.sql, migrations and seeds. data-pipeline, datasets and uploads are reserved. scripts contains Windows launchers. See [roadmap](docs/PROJECT_ROADMAP.md).

## Windows setup

Use Node 24 with npm 11, Python 3.15 x64 with pip and venv, Git and XAMPP MariaDB 10.4.32. Start MySQL in XAMPP Control Panel. Docker and Redis are optional.

~~~powershell
Set-Location C:\content-recommendation-system
npm.cmd run setup
~~~

Setup preserves existing .env files, installs npm workspaces and uses ml-service/.venv directly. Set $env:PYTHON to the full interpreter path before setup if needed. Review each .env against its .env.example. Follow [database provisioning](docs/DATABASE_SCHEMA.md) for the separate migration and runtime accounts. Never expose secrets under NEXT_PUBLIC_.

This installation already includes migration 004. Never replay initialization against the shared database. The migration command is isolated to QA and requires preconfigured accounts. See [database isolation](docs/DATABASE_ISOLATION.md). Start the existing services with npm.cmd run dev only when their ports are available.

Use Ctrl+C to stop. Individual npm.cmd run targets are dev:frontend, dev:admin, dev:backend and dev:ml. Default URLs are http://localhost:3000 and http://localhost:3001. Each app reads PORT. Update backend FRONTEND_URL, ADMIN_URL and ML_SERVICE_URL and both NEXT_PUBLIC_API_URL values together when changing ports. Restart after changes.

## Admin portal

Follow [Super Admin setup](docs/ADMIN_AUTHENTICATION.md) to configure local credentials and run npm.cmd run create:super-admin. Open http://localhost:3001/login. See the [API reference](docs/API_REFERENCE.md). Use npm.cmd run test:admin only before permanent bootstrap on an empty local installation.

## Master Management

Open [Categories](http://localhost:3001/masters/categories) after signing in. See [taxonomy setup and operations](docs/CONTENT_TAXONOMY.md) and the [future feature contract](docs/ML_FEATURE_SCHEMA.md). Run npm.cmd run test:taxonomy for isolated fixture and browser checks.

## Editorial workspace

Read [Content management](docs/CONTENT_MANAGEMENT.md) and [Publishing workflow](docs/PUBLISHING_WORKFLOW.md). After migration and seeding, sign in at http://localhost:3001/contents. Set CMS_UPLOAD_DIR and CMS_API_ORIGIN on the backend and NEXT_PUBLIC_TIMEZONE on the admin site if overriding local defaults. Keep uploads outside public folders. Run npm.cmd run test:cms on a dedicated, seeded development instance with Chrome and a current backend build. The test operates on temporary records and exercises the real scheduler.

## Verification

Run npm.cmd test in a second terminal with all services running. It checks the live API, rendered HTML, Python imports and ML endpoints. Run npm.cmd run lint for Oxlint and TypeScript checks and npm.cmd run build for both Next.js builds and backend compilation.

Express at http://localhost:5000/api/v1 provides GET /health for liveness. Development adds /health/database (SELECT 1), /health/ml and /status (aggregate). Dependency failures return 503. FastAPI at http://127.0.0.1:8000 provides / and /health plus development /docs and /api/v1/models/status.

## Troubleshooting

Use netstat -ano to identify port conflicts before changing ports. Check XAMPP, database name and credentials for database errors. For ML errors check /health directly and rerun setup if imports fail. If PowerShell blocks npm.ps1 use npm.cmd. Use localhost for the web and Express listeners. Keep local diagnostics off public networks.
## Database testing

All database regression suites require the isolated 13306 environment. Follow [Database isolation](docs/DATABASE_ISOLATION.md) before using test commands. Normal XAMPP on 3306 is reserved for persistent data.

## Phase 5 data management

See [setup and limits](docs/DATA_COLLECTION.md), [providers](docs/DATA_CONNECTORS.md), [review](docs/DATA_IMPORT_WORKFLOW.md), [classification](docs/CONTENT_CLASSIFICATION.md) and [ML export](docs/ML_FEATURE_SCHEMA.md). Both installations have migration 004. Automated testing stays on 13306. The original worker remains paused. See [Phase 5 checkpoint](docs/PHASE_5_CHECKPOINT.md). Older bootstrap instructions involving privilege changes are superseded by the permanent [database rules](docs/DATABASE_ISOLATION.md).

See the [Phase 6 deployment checkpoint](docs/PHASE_6_CHECKPOINT.md) for Fieldnote, reader APIs and deployment restrictions.
