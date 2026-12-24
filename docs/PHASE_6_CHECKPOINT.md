# Phase 6 | Fieldnote

Deployed locally on 23 December 2026. The original content_recommendation_db on 3306 has migrations 001 through 005, the Readers seed and the seven scoped grants listed below. Fieldnote runs on http://localhost:3000, administration on http://localhost:3001, API on http://localhost:5000 and FastAPI on http://localhost:8000. Run npm run dev only when all four ports are available. Keep automatic ingestion disabled. The one-time deployment authorization is exhausted. Preserve admin 5 and both category mapping tables. No behavioral event collection or ML training. Phase 7 needs separate approval.

## Deployment verification

The private pre-deployment backup is %LOCALAPPDATA%/ContentRecommendationBackups/approved-005-1798045689878.sql. SHA-256 is fda6dc91a1a55732ad90b63d5d65806e33db9b2bf85fce3f6f80802d275f18e3. Verified all 42 readable definitions and row counts including the recovered mapping. Excluded the inaccessible original mapping table. Protect the dump as sensitive data.

Verified administrator 5 login, profile, reader management, CMS and dataset access, then logged out with zero outstanding sessions. Verified HTTP success on all four services, reader taxonomy, feed and search. The original has no published articles. No QA data was copied. Use the isolated database for all automated workflow tests.

## QA review

Use http://localhost:13000 with a disposable QA identity. Register, select a profession and interests, choose personalization, then compare For You and Latest. Likes, saves and category or topic follows persist per account. The admin Readers page at http://localhost:13001/readers uses readers.view and readers.manage. Suspension revokes sessions. See [desktop](screenshots/phase-6/desktop-feed.png), [mobile](screenshots/phase-6/mobile-feed.png), [dark](screenshots/phase-6/mobile-dark.png) and [admin](screenshots/phase-6/admin-readers.png).

Follow DATABASE_ISOLATION.md. The existing isolated schema already has 005. scripts/qa-readers.mjs checks the isolated instance, backs up the project schema and verifies scoped grants. Do not rerun provisioning as a regression step. After building, prepare the isolated copies with services stopped, then run the QA backend and both QA web processes. With only those targets active run node scripts/verify-readers.mjs. It publishes synthetic samples through the QA CMS workflow and retains QA reader data. Keep .qa-13306 private.

## API under /api/v1

- POST reader/register, reader/login, reader/logout, reader/password. Writes require the frontend origin and X-Reader-Request header. Sessions use a separate HttpOnly cookie with server-side token hashes.
- GET reader/me, reader/taxonomy, reader/posts/:slug and reader/feed. Feed parameters include view, id, q and cursor. Views include for-you, popular, latest, following, saved, category, topic, search and related.
- PATCH reader/profile and PUT reader/preferences.
- PUT or DELETE reader/likes/:id, reader/saves/:id, reader/follows/:id and reader/topic_follows/:id.
- GET admin/readers and PATCH admin/readers/:id/status.

## Data and limits

005 adds tbl_users with SELECT, INSERT, UPDATE and tbl_user_sessions, tbl_user_interests, tbl_user_follows, tbl_user_topic_follows, tbl_user_likes and tbl_user_saves with SELECT, INSERT, DELETE for the runtime on each deployment. The seed adds the Readers module and permissions. No new global grants.

Only published CMS records qualify. Imported drafts require editorial publication. For You uses explicit follow, interest and profession matches with recency. Popular uses recent likes. Stable pages of ten use server-local snapshots for up to 2,000 ranked IDs. Refresh after expiry, eviction or server restart. Multi-instance hosting would need shared cursor storage. The non-QA frontend and API require READER_ENABLED=1 in their local environment files. Both are enabled.

## Deployment regression results

Isolated 13306 rerun passed 41 reader responses and browser flows, 59 CMS checks and browser verification, and 45 import responses with Chrome at 1366 and 390 pixels. Six synthetic drafts and duplicate replay stayed on QA. Backend TypeScript build passed. The original installation was checked using the authorized admin login and read-only service checks. Phase 7 remains on hold.
