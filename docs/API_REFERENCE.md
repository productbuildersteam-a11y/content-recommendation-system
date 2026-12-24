# Admin API

Base URL http://localhost:5000/api/v1/admin. Send JSON with credentials included. Mutations require Origin http://localhost:3001 and X-Admin-Request set to 1. Responses carry success and data or error. Creates return 201. Errors include 400 invalid input, 401 invalid session, 403 forbidden, 404 missing, 409 conflict and 429 rate limited.

| Method | Path | Purpose |
|---|---|---|
| POST | /auth/login | email and password |
| POST | /auth/refresh, /auth/logout | Rotate or revoke the cookie family |
| GET | /auth/me, /profile | Safe profile, roles, navigation and grants |
| POST | /auth/change-password | currentPassword and password |
| PATCH | /profile | name and mobile |
| GET | /dashboard, /system-health, /audit-logs | Counts, readiness and audit history |
| GET, POST | /admins | List or create with name, email, password, mobile, status and roles |
| GET, PATCH, DELETE | /admins/:id | Read, update or delete |
| PATCH | /admins/:id/status | Set status to 0 or 1 |
| POST | /admins/:id/reset-password | Set password and revoke sessions |
| GET, POST | /roles | List or create with name, slug, description, status and optional permissions |
| GET, PATCH, DELETE | /roles/:id | Read, edit or delete unassigned roles |
| PUT | /roles/:id/permissions | Replace permissions with an array of numeric IDs under permissions |
| GET | /permissions | Module-wise action catalog |
| GET, POST | /modules | List or create with name, slug, route, icon, parent_id, sort_order and status |
| GET, PATCH | /modules/:id | Read or edit. Disable instead of deleting |

Lists accept page, size, q and status where applicable. Results contain items, total, page and size. Roles and permissions use numeric ID arrays. Module parents and routes may be null. Supported actions are view, create, edit, delete, export and manage. Export is reserved. See ADMIN_AUTHENTICATION.md for restrictions. Phase 1 liveness endpoints are documented in README.md.
## Phase 3

Under /api/v1/admin use categories, subcategories, professions, interests, tags, content-types or languages as the resource. GET and POST /{resource} list or create. GET, PATCH and DELETE /{resource}/:id read, edit and remove. PATCH /{resource}/:id/status accepts status 0 or 1. PATCH /categories/bulk-status accepts ids and status. Use page, size (1 to 500), q, status and subcategory category_id filters. All resources require name. Languages require native_name, language_code and direction. Others require slug. Subcategories require category_id. Optional image is a base64 data URI or null. See CONTENT_TAXONOMY.md for limits and permissions.

GET and PUT /professions/:id/interests, /interests/:id/categories and /interests/:id/subcategories read or replace assignments. GET returns an array. PUT accepts {"mappings":[{"id":12,"relevance_weight":0.75,"status":1}]}. The ID is the target record. Only available targets are replaced. Duplicate, referenced or unavailable records return 409. Bad fields return 400. Invalid images return 422. GET ?options=profession-interests or ?options=interest-categories on related masters supplies active selectors. Subcategory editors use categories?options=subcategories for the parent list.

Under /api/v1/public, GET /categories, /categories/:id/subcategories, /professions, /interests, /languages and /content-types return active paginated lookups without audit fields. GET /images/:file returns generated WebP images.

## Editorial endpoints

Under /api/v1/admin all writes retain the existing cookie and origin controls. Return envelopes use success and data or error. Use page, size (1–500) and q on lists.

- GET and POST /contents list and create drafts. GET /contents/options supplies active editorial references. GET, PATCH and DELETE /contents/:id read, update and soft-delete. Use title, slug, content_type_id, language_id and source_id with content, content_format, visibility, metadata, excerpt, thumbnail_media_id, media_ids, primary_category_id, category_ids, subcategory_ids, tag_ids, interest_ids, profession_ids, interest_weights and profession_weights. Weights are ID-keyed objects.
- Query filters include category_id, subcategory_id, interest_id, profession_id, language_id, content_type_id, type, source_id, status, featured, from, to and sort (title, published, oldest or newest).
- POST /contents/:id/{submit-review,approve,reject,publish,schedule,cancel-schedule,archive,restore}. Pass remark on rejection and scheduled_at as a timestamp with offset for scheduling. PATCH /contents/:id/featured takes is_featured 0 or 1. POST /contents/bulk-action takes ids and action for up to 50 records, applied atomically.
- GET /contents/:id/revisions and /contents/:id/status-history. POST /contents/:id/revisions/:revisionId/restore adds a draft snapshot.
- GET /media, POST /media/upload with name and data (base64 data URI) or files array. GET, PATCH and DELETE /media/:id. GET /media/:id/file requires media.view. Filter by file_type image or pdf.
- GET and POST /content-sources, GET, PATCH and DELETE /content-sources/:id. Use name, slug, source_type, website_url, feed_url, license_name, license_url, attribution_text, description, status and reuse_permission.
- Public GET endpoints under /api/v1/public are /contents, /contents/featured, /contents/:slug and /media/:id/file. The featured slug is reserved. Eligibility and permissions are documented in PUBLISHING_WORKFLOW.md and CONTENT_MANAGEMENT.md.

## Phase 5

Use authenticated /api/v1/admin requests with the existing X-Admin-Request header. List pages accept page starting at 1 and return up to 50 rows. Routes live in backend/src/routes/data.ts. Mutations require action permissions in addition to view. No existing custom role receives new grants.

- GET data-dashboard and import-logs
- GET, POST, PATCH by ID and soft DELETE for data-connectors, classification-rules and import-schedules. POST data-connectors/{id}/{test|discover|sync} and classification-rules/test.
- GET datasets, datasets/options, datasets/{id}, its files and preview. POST datasets/upload with connector_id and files containing name and base64 data. PUT datasets/{id}/mappings with fields. POST validate, classify or import under the dataset. Import requires confirm true.
- GET import-staging with optional dataset_id. PATCH an ID with the five taxonomy ID arrays. POST approve or reject under the ID, or bulk-review with ids and action.
- GET import-jobs, details, logs, records and error-report. POST cancel, pause, resume or retry under a job ID.
- GET dataset-exports and individual manifests. POST purpose and format to produce an authorized download.
- FastAPI internal POST /api/v1/data/{preview|normalize|validate}, /api/v1/classification/{predict|batch} and GET /api/v1/classification/status require X-Ingest. Never send this header from a browser.

See [Phase 6](PHASE_6_CHECKPOINT.md) for isolated reader endpoints, tables, grants and testing boundaries.
