# Future feature contract

No predictions, training, behavioral data collection or onboarding are included. Record the taxonomy snapshot time and feature vocabulary version for reproducibility. MariaDB integer primary keys identify entities. Never use display position, mutable slugs or numeric distance between IDs as semantic features.

| Field | Representation and origin |
|---|---|
| profession_id | Nullable profession ID from a future user profile |
| interest_ids | Sorted unique active interest IDs from explicit choices or separately identified defaults |
| category_ids | Sorted unique category IDs |
| subcategory_ids | Sorted unique subcategory IDs with active parents |
| tag_ids | Sorted unique IDs from future content metadata |
| language_code | Normalized language code joined via language ID |
| content_type_id | Nullable format ID for a future item |
| interest_relevance_weights | Map keyed by interest ID with decimal values from 0 to 1 and provenance stored separately |

Manual weights express editorial relevance. Zero is a valid weight. Missing means unknown. Keep explicit choices, profession defaults, category affinities and observed events separate. Exclude inactive edges and entities at extraction. Avoid double counting the same category through a subcategory.

Future experiments may encode categorical IDs with versioned one-hot or multi-hot columns, combine sparse vectors with TF-IDF text for cosine similarity, and compare normalized K-Means inputs. Random Forest and Logistic Regression require observed labels and time-based validation. Hybrid ranking requires calibrated scores and evaluation before serving. No quality claims are implied.
## Editorial feature projection

Use one row per eligible content_id (tbl_contents.id) at an explicit UTC snapshot time. Select title, plain_text, excerpt, content_type_id, language_code (join language_id), word_count, reading_time in minutes, published_at, source_id and content_hash. Aggregate sorted distinct category_ids, subcategory_ids, interest_ids, profession_ids and tag_ids from the five mapping tables independently to avoid Cartesian duplicates. Preserve primary_category_id, interest_weights and profession_weights. Treat a missing body hash as absent text. Track source permission, revision number, extraction date and vocabulary version separately.

Before any future dataset export, recheck visibility and license scope. Exclude deleted, future, private and nonpermitted text. Tokenize clean text for future TF-IDF or embeddings, use versioned multi-hot taxonomy features and calculate age relative to snapshot time. Editorial weights are inputs only. No engagement labels, predictions or training records are generated here. Future import adapters should stage, validate, deduplicate and submit drafts through the same policy.

## Phase 5 export

The export endpoint returns a CSV or JSONL payload and a JSON manifest with purpose, format, checksum, version, filters, count and UTC timestamp. The SHA-256 checksum covers the exact UTF-8 payload. CSV text cells with formula prefixes are escaped. Fields cover content ID, title, excerpt, plain text, five taxonomy ID lists, language code, type and source IDs, publication date, word count, reading time, content hash and source revision. No administrator or credential fields.

Only public published records with matching provenance, explicit ML authorization at capture and export, permitted source rights and unchanged text hash qualify. The endpoint refuses empty or over-500 results and exports above 8 MB. Corpus, evaluation, benchmark and classification purposes are separate. Approved classification, evaluation and benchmark records export separately from staging with null content_id and a staging_id. These exports require active taxonomy and matching current and captured rights. Records with exact content hashes approved across different purposes are excluded from staging exports. They never enter the CMS. User interactions are excluded.
