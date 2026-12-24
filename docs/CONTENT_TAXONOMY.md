# Master Management

From the repository root run npm.cmd run db:migrate, npm.cmd run db:seed (base roles) and npm.cmd run db:taxonomy. Start services once with npm.cmd run dev. Sign in on port 3001 and use Master Management.

The taxonomy seed transaction registers two navigation groups and nine destinations and creates the initial vocabulary. The seed.taxonomy.v1 marker in tbl_settings prevents reruns from recreating deleted or renamed defaults. Extend seeds with new version markers. No admin grants or mapping weights are seeded.

The seven master destinations use their resource slug plus .view, .create, .edit and .delete. Status and category bulk changes require edit. Role administrators explicitly assign grants in the existing matrix. Super Admin retains access. Mapping uses profession-interests or interest-categories with view to read and manage to replace. Export is reserved. Empty groups are hidden.

Use stable IDs for integrations. Names, slugs, ordering and visibility can change. Subcategory slugs are scoped to a parent. Deactivate referenced records instead of deleting them. Inactive parents hide children from onboarding and mapping options. Existing edges to unavailable targets remain stored. Select a source, edit the weight and status of each selected target, then save. Uncheck to remove an available edge. Reset reloads saved data. Switching source or target type discards unsaved edits. Each save replaces the available set for one source and one target type. Concurrent edits use last save wins.

Category and subcategory uploads accept nonanimated JPEG, PNG and WebP data up to 2 MiB and 16 million pixels. The API decodes, resizes to fit 1280 × 1280, and re-encodes to WebP under uploads/taxonomy with generated names. Files are public by URL. Keep private material out. Replaced files may remain on disk. Back up uploads with MariaDB and review orphans before removal.

Run npm.cmd run test:taxonomy with local services, Chrome, migration credentials and development mode. The test creates unique fixture accounts and a temporary role, exercises APIs and Chrome, and removes its fixtures. Audit events and ID gaps remain. The older test:admin bootstrap suite requires an empty installation. Run npm.cmd test, npm.cmd run lint and npm.cmd run build for regression checks.
Run npm.cmd run test:rollback to exercise the mapping service against a MariaDB savepoint. It simulates an audit failure after the mapping write and verifies rollback before discarding the entire fixture transaction.
