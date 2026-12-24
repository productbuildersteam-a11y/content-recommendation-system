# Phase 5 checkpoint, 23 December 2026

Development is paused. Do not start Phase 6 or enable original background imports without approval. Use the project runtime for normal operations. The local test server and development websites may be stopped safely when idle. Follow DATABASE_ISOLATION.md for a restart.

## Deployment

Verified the project identity and read-only runtime visibility on 3306. Backed up 31 readable project tables to the private local ContentRecommendationBackups directory before migration. The preserved inaccessible table was excluded. The dump is approved-004-1798039213616.sql with SHA-256 d5ae6324b7fe49f3447b4d37a593568801c2d2ed95c901bc70251874785edc5c. It contains sensitive data and must stay outside source control.

MariaDB committed the 11 additive table definitions. Initial seed execution stopped on a table qualification error. The seed transaction rolled back. Verified the backup and empty new tables, corrected the qualification and committed the seeds and migration marker. Verified migration versions 001 through 004, 16 routes, three GitHub configurations, 15 keyword rules and active permanent administrator 5. No automated tests or downloaded rows were sent to the original database. The prior fixture cleanup was not repeated.

The user authorized a one-time exception for the following grants to crs_runtime@localhost in content_recommendation_db. Runtime metadata matched all entries. No schema-wide or global privileges were added.

| Rights | Tables |
| --- | --- |
| SELECT, INSERT | tbl_datasets, tbl_dataset_files, tbl_import_logs, tbl_imported_content_records, tbl_dataset_exports |
| SELECT, INSERT, UPDATE | tbl_data_connectors, tbl_import_jobs, tbl_import_staging, tbl_import_schedules, tbl_classification_rules |
| SELECT, INSERT, DELETE | tbl_dataset_column_mappings |

The migration and seeds are database/migrations/004_data.sql and database/seeds/data.mjs. The API implementation is in backend/src/routes/data.ts with services/ingestion.ts and services/providers.ts. Existing routes/admin.ts, routes/cms.ts, app.ts and server.ts integrate authorization, provenance, upload limits and job dispatch. FastAPI parsing and scoring live in ml-service/app/api/ingestion.py, registered in app/main.py. The admin implementation comprises components/Data.tsx, Portal.tsx, CMS.tsx, lib/api.ts and the catch-all page. See API_REFERENCE.md for endpoints, DATA_CONNECTORS.md for credentials and DATA_IMPORT_WORKFLOW.md for the review flow.

## Verification

The completed Phase 2, taxonomy and CMS tests were checked from saved logs. Additional runs exercised the new paths on 13306 with project-local data, backend 15000, admin 13001 and frontend 13000. Only the loopback FastAPI parser on 8000 is shared.

| Area | Verified outcome |
| --- | --- |
| Foundation | Six service and web tests, ten Python tests and pip dependency check passed |
| Access | 40 admin API checks and browser verification passed |
| Taxonomy | 130 HTTP assertions, nine routes at 1366 and 390 pixels and rollback test passed |
| CMS | 59 API checks and browser suite passed. Both standard and recovered relationship paths passed in isolated transactions |
| Import | 51 API responses checked in the extended run. Six new private drafts, six duplicates flagged, one explicitly approved revision, zero draft failures |
| UI | Chrome at 1366 and 390 pixels passed all 16 data sections and dataset details, using the job detail view for import history |
| Security | Forbidden connector operation, unsafe paths, SSRF, malicious XML, archive traversal, formula handling, unconfirmed import, purpose separation and missing credential handling checked |
| Exports | Synthetic classification, evaluation and benchmark records exported to CSV and JSONL with matching checksums. Raw marker excluded. Corpus refused staging-only data |
| Quality | Workspace lint, TypeScript, Express build and both Next.js production builds passed |

The first synthetic demonstration and the extended run together left 12 private QA drafts and 13 provenance entries, including the revision. No QA admins or active jobs remained. The synthetic fixture is fixtures/synthetic.json. Explicit taxonomy labels matched all six examples, including Social Media Marketing, Digital Marketing, AI & Technology, Web Development, Event Planning and Business & Startups. The label score of 1 reflects an exact label, not accuracy. Separate tests exercised keyword matching and low-confidence review.

GitHub's raw host failed on repeat verification. The commit-pinned Contents API succeeded for all three repositories. The live previews counted 528 financial Q&A CSV rows, 999 XLSX benchmark rows and 63 JSONL evaluation records. The Hugging Face viewer returned three rows from cornell-movie-review-data/rotten_tomatoes. NASA RSS returned three items. All real-source checks were previews only. Repository licenses and source reuse are separate decisions. See DATA_CONNECTORS.md.

## Limits and restart

Kaggle had no private token. Only a synthetic authorized response and missing-token handling were tested. Atom, API pagination, rate-limit responses and conditional RSS used deterministic fixtures. No final model, personalization or behavior tracking exists. The engine uses bounded file and batch sizes, one active worker per process and a bounded similarity candidate list. No local Parquet decoding or scanned PDF OCR. No live gated dataset was tested. Full long-duration scheduling, forced process interruption, large-scale ingestion and a published production corpus export have not been certified.

Run the QA setup in DATABASE_ISOLATION.md before the verification scripts. verify-providers.mjs makes external preview requests. verify-imports.mjs creates clearly marked synthetic drafts in QA. verify-ingest-guards.mjs and verify-exports.mjs use isolated database transactions. Published production data must never serve as test fixtures.

The next phase, if approved later, should scope consent-based preferences and offline evaluation. No Phase 6 code has been started.