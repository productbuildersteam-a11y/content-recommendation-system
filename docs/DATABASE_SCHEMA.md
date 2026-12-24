# MariaDB access schema

Migration 004 is installed in content_recommendation_db. Keep backend/.env and database/.env private. Use the existing separate runtime and migration accounts. The CLI migration path requires the isolated server on 13306. Do not provision accounts, change privileges or rerun setup on shared XAMPP. The approved Phase 5 grants are recorded in PHASE_5_CHECKPOINT.md.

Versioned SQL under database/migrations uses InnoDB and utf8mb4. Each migration is recorded in tbl_migrations after completion. Use single statements separated by semicolons, idempotent DDL and sequential execution. MariaDB DDL can implicitly commit. Run npm.cmd run db:seed after migrations. Reruns preserve the existing system role and configured modules.

- tbl_admins contains contact data, password hash, status and last login. tbl_admin_roles links admins to tbl_roles.
- tbl_modules has a self-referencing parent and unique route and slug. tbl_permissions stores six actions for each module. tbl_role_permissions maps grants.
- tbl_refresh_tokens holds hashed credentials, family, expiry and revocation timestamps.
- tbl_audit_logs retains event, actor, target, client address and agent. Deleting an actor clears their reference. Runtime access is select and insert only.
- tbl_settings reserves key/value storage. Runtime access is read-only.
- tbl_migrations records applied versions. Runtime has no migration grants.

Use docs/ADMIN_AUTHENTICATION.md for bootstrap and test procedures.
## Migration 002_taxonomy.sql

Seven indexed masters use integer IDs, status and timestamps. tbl_categories and tbl_subcategories have nullable administrator references with SET NULL. Subcategories reference a category and are unique by category_id and slug. tbl_professions, tbl_interests, tbl_tags and tbl_content_types have globally unique slugs per table. tbl_languages uses a unique language_code and ltr or rtl direction.

tbl_profession_interests links profession_id and interest_id. tbl_interest_categories links interest_id and category_id. tbl_interest_subcategories links interest_id and subcategory_id. Each pair is unique with restrictive foreign keys, status and a relevance_weight decimal constrained to [0,1]. The existing runtime account receives data access only. Run npm.cmd run db:taxonomy after migrations and base seed.

### Planned user preferences

There is no compatible user identity table. Administrator IDs must never identify end users. After designing tbl_users, plan tbl_user_profiles(user_id PK/FK, profession_id nullable FK), tbl_user_interests(user_id, interest_id), tbl_user_categories(user_id, category_id), tbl_user_subcategories(user_id, subcategory_id) and tbl_user_languages(user_id, language_id, priority). Each join needs a unique pair, foreign keys, source, consent timestamp, selection timestamp and revocation state. Design deletion and consent withdrawal together. No user tables were created.

## Migration 003_cms.sql

tbl_contents is the shared entity for all dynamic types. It references tbl_languages, tbl_content_types, tbl_content_sources, tbl_media_library and administrator IDs. It holds sanitized HTML, author input, derived plain text, normalized title, unique canonical and content digests, SEO data, metadata JSON, rights context, publication dates and retry state. External IDs are unique per source. Deleted items retain their slug and duplicate identifiers.

tbl_content_categories stores is_primary. tbl_content_subcategories, tbl_content_tags, tbl_content_interests and tbl_content_professions link existing IDs. The last two carry editorial weights. tbl_content_media preserves media role and order. All joins enforce unique content/target pairs. tbl_media_library stores generated filenames, dimensions and provenance. tbl_content_revisions stores numbered JSON snapshots and tbl_content_status_history records transitions. Timestamps use UTC. Seed with npm.cmd run db:cms. See CONTENT_MANAGEMENT.md for module registration.

## 004_data.sql

The additive InnoDB migration creates tbl_data_connectors, tbl_datasets, tbl_dataset_files, tbl_dataset_column_mappings, tbl_import_jobs, tbl_import_staging, tbl_import_logs, tbl_imported_content_records, tbl_import_schedules, tbl_classification_rules, tbl_dataset_exports. Export manifests have their own table for version tracking. Seeds reference the existing content sources and Data Management group. No custom role grants. A generated unique active connector key prevents overlapping jobs. Staging is unique per dataset and ordinal. Provenance enforces uniqueness of the record key, hash and staging ID. CMS writes use the existing editorial service and mappingTable helper. Do not use the damaged original relationship on 3306.

See [Phase 6](PHASE_6_CHECKPOINT.md) for isolated reader endpoints, tables, grants and testing boundaries.
