
# Provider settings

Create or choose a CMS source first. Confirm its attribution, licensing and reuse scope independently of collection, storage and ML consent. Never paste access tokens in URLs, mapping defaults, query fields or files. Reference names are uppercase identifiers. For reference TEAM use backend environment variables INGEST_GITHUB_TEAM, INGEST_HUGGINGFACE_TEAM or INGEST_KAGGLE_TEAM containing the corresponding bearer token. Use an authorized account for restricted datasets. Never expose these in NEXT_PUBLIC variables.

GitHub accepts owner/repo or the clean repository URL. Discover lists supported files and the commit. Enter a branch, tag or SHA and a repository-relative path. Supply an optional expected SHA-256 checksum. GitHub limits unauthenticated REST calls to 60 per hour per IP under its [rate policy](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api). Respect quota resets. Discovery flags a truncated recursive tree. No cloning or execution.

- [Financial QA](https://github.com/Adi8885/financial-qa-dataset) at 9355600ee9e23576e9d4735336e94d9fa2a57474 has 528 records in financial_qna_with_metadata.csv. Map Questions and Answers and retain Contexts, Page_no, Year, Quarter, Entity and Document in staging. The repository MIT label does not establish rights to every underlying report.
- [FinRAG-QA](https://github.com/Lsilotto/FinRAG-QA) at a539a4e245371f5570dd83c1ad33a633bd133336 has 999 rows on Dataset.xlsx Sheet1. Banking evaluation only. No confirmed license.
- [finance-rag](https://github.com/preetham789/finance-rag) at 096e6a785ad69f8cb5fb283792d5fee1d95cb340 is implementation code. Its data/test_sets/eval_set_v2.jsonl contains 63 evaluation objects plus comment lines. No confirmed license. Do not treat them as articles.

Hugging Face accepts a dataset ID, configuration and split. Use the [viewer rows API](https://huggingface.co/docs/dataset-viewer/rows) for bounded incremental reads or choose a supported file when pinning a revision. No local Parquet decoder. No remote dataset code. Kaggle requires an authorized API token, owner/slug, optional numeric version and selected path. A single-file archive must match the requested name. Confirm live compatibility before use.

RSS/Atom and REST require exact HTTPS URLs in the comma-separated backend INGEST_ENDPOINTS list, including any trailing slash. For credentials additionally bind INGEST_ENDPOINT_TEAM to that exact URL and store INGEST_API_TEAM or INGEST_RSS_TEAM on the backend. Only approve trusted data endpoints. REST parameters are a JSON object of public strings. Use a dot-separated array path and a page parameter for up to five pages. RSS validators are reused. The reader never crawls article links. Treat untrusted metadata as plain text.
