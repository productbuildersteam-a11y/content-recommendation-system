
# Reviewing an import

1. Open /data/connectors or a provider page. Select a source, connector, defaults, purpose and storage approval. Only corpus datasets can enter the CMS. Select a local connector with Edit to expose the upload control.
2. Upload small files or choose a remote file and sync. Open the resulting dataset under /data/datasets. Check attribution, file size, sheets, truncation, missing values and source rights.
3. Map fields, choose trim or case transformations and explicit defaults. Save to queue cleaning, validation, duplicate checks and classification. Original fields stay in staging. No dates or missing financial facts are generated.
4. Inspect /data/import-history and /data/staging. Correct taxonomy choices, review near matches and approve each eligible row. Rejected, blocked and duplicate rows stay out. Exact matches are skipped. For a changed record with the same source key, explicitly approve a draft revision with contents.edit. The worker verifies the revision, content hash, current permissions, privacy and draft status before writing. Manually edited and published records require editorial reconciliation.
5. Confirm draft creation on the dataset. The worker rechecks privileges and rights. CMS source links require attribution. Only the existing CMS review process can publish. Open the results, download errors and follow draft links. To resolve malformed data correct the source and stage a new dataset. No automated replacement of published content.
