# Content management

Use npm.cmd run db:migrate, db:seed, db:taxonomy and db:cms in order (prefix each with npm.cmd run). Version 003 adds the editorial tables. The CMS seed registers three sidebar groups, thirteen destinations, twelve grants and the Manual publishing source. Existing role memberships and grants are preserved.

## Authoring

Sign in at /login on the admin site. /contents opens the shared searchable list. Its presets are articles, news, videos, drafts, review, published, scheduled, featured and archived. Filter dates use UTC creation dates. /contents/create accepts active masters from /contents/options. Use /contents/{id} for status changes, /edit to modify a draft or rejection, /preview for the saved version and /revisions to inspect snapshots. Save & preview persists changes. After approval, use the details page to schedule. Use /media for uploads and /content-sources for registration. Nothing retrieves remote sources.

Use contents.view for reading. Pair it with contents.create for drafts, contents.edit for revisions, submission and restoration, contents.review for rejection, contents.approve for approval, contents.schedule for scheduling and cancellation, contents.publish for publication, feature changes and archiving, or contents.delete for soft deletion. Presets inherit contents.view. Media and source masters use media.view and content-sources.view, plus the corresponding .manage to mutate. Grant media.view to editors handling attachments. The role matrix derives columns from permission definitions.

## Body and metadata

HTML is allowlisted server-side. Markdown is rendered then sanitized. Text is escaped. Image sources must identify a local library file. Set CMS_API_ORIGIN to the API origin without a trailing slash if different from http://localhost:5000. Set NEXT_PUBLIC_TIMEZONE to an IANA time zone for display (default Asia/Kolkata). Schedule entry uses the browser time zone and sends an ISO instant.

Choose one primary category before publishing. Extra categories, matching subcategories, interests, professions and tags are optional. Weight 1 is the default. News needs a summary, source date and URL. Video requires provider, video URL, duration in minutes, thumbnail and summary. Tutorials require difficulty and duration. Reports require organization, publication date, reporting period, source URL and PDF. Other content types use the common format rules. Types with specific validation are identified by stable slugs.

Normalized title collisions require confirm_title. Slug, exact normalized nonempty body SHA-256, normalized canonical URL and source plus nonblank external ID collisions block separate copies, including soft-deleted records. Update the original through its workflow. Canonical normalization removes fragments and common tracking keys and sorts query parameters.

## Rights and media

Only permitted sources can supply full text. Unknown, restricted and link_only sources require an attributed external_link with original URL and no body, excerpt, metadata or attachments. Verify the right to link and attribution before publishing. Manual publishing is intended for owned material. Never put API credentials in URLs. No server-side download or embed occurs.

CMS_UPLOAD_DIR defaults to ../uploads/cms relative to backend. Keep this outside static roots. Uploads use server-generated names. PNG, JPEG and WebP are decoded and re-encoded. Static PDF uploads are parsed, screened for active features, rewritten and served as attachments. The preview uses a first-page canvas. Maximum input is 5 MiB per file, 20 megapixels per image and 500 pages per PDF. Batch requests are capped at 15 MiB JSON. The browser uploads successive files individually. Admin URLs require authenticated media access. Public URLs resolve only through currently eligible content. Reuse of a file in a public item makes it public. A current or historical reference prevents removal. Add independent malware scanning and resource isolation before accepting untrusted uploads at scale.

## Testing

Use a dedicated development database with Phase 1–4 seeds. Run npm.cmd run build before npm.cmd run test:cms so scheduler probes use the current compiled backend. Start all four services with the same database settings. Chrome is required. The suite creates temporary admin identities and identifiable fixtures. It removes them in finally. Real audit events and ID gaps remain. A process or machine crash can interrupt cleanup. Run concurrent worker probes only on an isolated database with no real pending schedules.