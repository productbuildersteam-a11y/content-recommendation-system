import { reviewedRow } from "./markdown";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { pool } from "./health";
import { env } from "../config/env";
import { remote, options } from "./providers";
import { Query, Row, fail, write, maps } from "./editorial";
export const sha = (b: string | Buffer) =>
  createHash("sha256").update(b).digest("hex");
export const dir = path.resolve("../datasets/private");
export async function store(b: Buffer) {
  await mkdir(dir, { recursive: true });
  const name = randomUUID();
  await writeFile(path.join(dir, name), b, { flag: "wx", mode: 0o600 });
  return name;
}
export async function ml(route: string, payload: Row) {
  const url = new URL("/api/v1/" + route, env.ML_SERVICE_URL);
  if (!["localhost", "127.0.0.1"].includes(url.hostname))
    fail("Internal ML host required");
  const token = await readFile(
    process.env.QA_INSTANCE ? "../../.env.ingestion" : "../.env.ingestion",
    "utf8",
  );
  const res = await fetch(url, {
    headers: { "X-Ingest": token.trim(), "Content-Type": "application/json" },
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(30000),
    body: JSON.stringify(payload),
  });
  if (!res.ok)
    fail(
      res.status === 422
        ? "Check file type, limits, sheet and text extraction (scans need OCR)"
        : "Processing unavailable",
    );
  return res.json();
}
export async function masters(q: Query) {
  const taxonomy: Row = {};
  for (const [k, t] of Object.entries({
    ...maps,
    language: "languages",
    content_type: "content_types",
  })) {
    if (k === "media") continue;
    taxonomy[k] = await q(
      "SELECT id,name" +
        (k === "subcategory"
          ? ",category_id"
          : k === "language"
            ? ",language_code"
            : k === "category"
              ? ",description"
              : "") +
        " FROM tbl_" +
        t +
        " WHERE status=1 ORDER BY name LIMIT 1000",
    );
  }
  return taxonomy;
}
export async function classify(q: Query, rows: Row[], defaults: Row) {
  const rules = await q(
    "SELECT * FROM tbl_classification_rules WHERE status='active' ORDER BY priority DESC LIMIT 500",
  );
  const candidates = await q(
    "SELECT id,concat(title,' ',left(plain_text,2000)) text FROM tbl_contents WHERE deleted_at IS NULL ORDER BY id DESC LIMIT 150",
  );
  return ml("classification/batch", {
    rows,
    defaults,
    rules,
    candidates,
    taxonomy: await masters(q),
  });
}
export async function register(q: Query, c: Row, files: Row[], uid: number) {
  const o = options.parse(JSON.parse(c.configuration_json));
  if (!o.storage || c.status !== "active")
    fail("Storage approval and active connector required");
  const [s] = await q(
    "SELECT * FROM tbl_content_sources WHERE id=? AND status=1",
    c.content_source_id,
  );
  if (!s) fail("Inactive source");
  const parts = [],
    records: Row[] = [],
    columns = new Set<string>();
  let size = 0;
  for (const f of files) {
    const ext = f.name.split(".").pop().toLowerCase();
    size += f.bytes.length;
    if (
      size > o.bytes ||
      records.length >= o.limit ||
      (o.formats.length && !o.formats.includes(ext))
    )
      fail("Check size, format or row limits");
    if (o.checksum && sha(f.bytes) !== o.checksum) fail("Checksum mismatch");
    const review = o.review;
    if (
      review &&
      (c.connector_type !== "github" ||
        o.identifier !== review.repo ||
        o.file !== review.path ||
        f.revision !== review.revision ||
        o.revision !== review.revision ||
        o.ml ||
        o.purpose !== "corpus" ||
        !s.attribution_text?.trim() ||
        (review.license === "MIT"
          ? s.reuse_permission !== "permitted" ||
            s.license_name !== "MIT" ||
            s.license_url !==
              "https://github.com/" +
                review.repo +
                "/blob/" +
                review.revision +
                "/LICENSE"
          : s.reuse_permission !== "link_only"))
    )
      fail("Check reviewed file, rights and source attribution");
    if (
      c.connector_type === "github" &&
      ext === "md" &&
      o.purpose === "corpus" &&
      !review
    )
      fail("Review Markdown before importing into the CMS");
    const reviewed = review ? reviewedRow(review, f.bytes) : null;
    if (reviewed && review?.license === "URL only")
      f.bytes = Buffer.from(reviewed.source_url);
    const p = reviewed
      ? { rows: [reviewed], columns: Object.keys(reviewed) }
      : await ml("data/preview", {
          name: f.name,
          data: f.bytes.toString("base64"),
          limit: o.limit - records.length,
          sheet: o.sheet,
          archive: f.archive || false,
        });
    records.push(...p.rows);
    p.columns.forEach((v: string) => columns.add(v));
    const { rows, ...meta } = p;
    parts.push({ f, meta, ext, count: rows.length });
  }
  const first = files[0],
    checksum = sha(Buffer.concat(files.map((f) => f.bytes)));
  const dataset_id = (
    await q("INSERT INTO tbl_datasets SET ?", {
      connector_id: c.id,
      content_source_id: s.id,
      name: first.name,
      source_identifier: o.identifier,
      source_revision: first.revision || o.revision,
      source_url: first.url || s.website_url,
      license_name: s.license_name,
      license_url: s.license_url,
      reuse_permission: s.reuse_permission,
      dataset_type: o.purpose,
      file_format: parts[0].ext,
      file_size: size,
      record_count: records.length,
      column_count: columns.size,
      checksum,
      created_by: uid,
      status: "preview",
      settings: JSON.stringify({
        defaults: o,
        columns: [...columns],
        files: parts.map((x) => x.meta),
      }),
    })
  ).insertId;
  for (const { f, ext, count } of parts) {
    const filename = await store(f.bytes);
    await q("INSERT INTO tbl_dataset_files SET ?", {
      dataset_id,
      filename,
      relative_path: filename,
      original_filename: f.name,
      file_format: ext,
      file_size: f.bytes.length,
      checksum: sha(f.bytes),
      record_count: count,
    });
  }
  const values = records.map((r, i) => [
    dataset_id,
    i + 1,
    JSON.stringify(r),
    "raw",
    "pending",
  ]);
  for (let i = 0; i < values.length; i += 25)
    await q(
      "INSERT INTO tbl_import_staging(dataset_id,row_number,raw_data_json,validation_status,review_status) VALUES ?",
      values.slice(i, i + 25),
    );
  await q(
    "UPDATE tbl_data_connectors SET last_sync_at=UTC_TIMESTAMP(),validators=? WHERE id=?",
    JSON.stringify(first.validators || {}),
    c.id,
  );
  return dataset_id;
}
const targets =
  "title excerpt content plain_text author_name source_url canonical_url external_id published_at language content_type category subcategory interests professions tags thumbnail_url".split(
    " ",
  );
export { targets };
function convert(row: Row, fields: Row[]) {
  const errors: string[] = [],
    out: Row = {};
  for (const f of fields) {
    const v =
      String(
        (Object.hasOwn(row, f.source_column) ? row[f.source_column] : null) ??
          "",
      ).trim() ||
      f.default_value ||
      "";
    if (!v && f.is_required) errors.push("Missing " + f.target_field);
    out[f.target_field] =
      f.transform_rule === "lower"
        ? v.toLowerCase()
        : f.transform_rule === "upper"
          ? v.toUpperCase()
          : v;
  }
  return { out, errors };
}
export async function queue(
  q: Query,
  connector_id: number,
  dataset_id: number | null,
  job_type: string,
  created_by: number,
  total_records = 0,
) {
  return (
    await q("INSERT INTO tbl_import_jobs SET ?", {
      connector_id,
      dataset_id,
      job_type,
      created_by,
      total_records,
    })
  ).insertId;
}
async function stage(q: Query, job: Row, d: Row, rows: Row[]) {
  const fields = await q(
    "SELECT * FROM tbl_dataset_column_mappings WHERE dataset_id=?",
    d.id,
  );
  const input = rows.map((x) => convert(JSON.parse(x.raw_data_json), fields));
  const results = await classify(
    q,
    input.map((x) => x.out),
    JSON.parse(d.settings).defaults,
  );
  for (const [i, x] of rows.entries()) {
    const { record: r, errors, ...classification } = results[i];
    errors.push(...input[i].errors);
    const key = sha(
      d.content_source_id +
        "|" +
        (r.external_id || r.canonical_url || r.source_url || r.content_hash),
    );
    const [dup] = await q(
      "SELECT i.content_hash,i.content_id,(SELECT MAX(id) FROM tbl_content_revisions WHERE content_id=i.content_id) revision_id FROM tbl_imported_content_records i WHERE i.source_record_key=? OR i.content_hash=? ORDER BY i.id DESC LIMIT 1",
      key,
      r.content_hash,
    );
    const [existing] = await q(
      "SELECT content_hash,normalized_title FROM tbl_contents WHERE content_hash=? OR canonical_hash=? OR (source_id=? AND external_id=?) OR normalized_title=? LIMIT 1",
      r.content_hash,
      r.canonical_url ? sha(r.canonical_url) : null,
      d.content_source_id,
      r.external_id || null,
      r.title?.toLowerCase() || "",
    );
    const [repeat] = await q(
      "SELECT id FROM tbl_import_staging WHERE dataset_id=? AND row_number<? AND (source_record_key=? OR JSON_VALUE(normalized_data_json,'$.content_hash')=?) LIMIT 1",
      d.id,
      x.row_number,
      key,
      r.content_hash,
    );
    const duplicate =
      repeat ||
      dup?.content_hash === r.content_hash ||
      existing?.content_hash === r.content_hash
        ? "exact"
        : dup
          ? "update"
          : existing || classification.near.length
            ? "near"
            : "none";
    if (duplicate === "update") {
      classification.previous = {
        content_id: dup.content_id,
        revision_id: dup.revision_id,
      };
    }
    const blocked =
      d.dataset_type !== "corpus"
        ? !(
            ["classification", "benchmark", "evaluation"].includes(
              d.dataset_type,
            ) &&
            JSON.parse(d.settings).defaults.ml &&
            d.reuse_permission === "permitted" &&
            r.content
          )
        : !(
            (d.reuse_permission === "permitted" && r.content) ||
            (d.reuse_permission === "link_only" && r.source_url)
          );
    const status = blocked ? "blocked" : errors.length ? "invalid" : "valid";
    await q(
      "UPDATE tbl_import_staging SET ? WHERE id=?",
      {
        import_job_id: job.id,
        source_record_key: key,
        normalized_data_json: JSON.stringify(r),
        classification_json: JSON.stringify(classification),
        validation_status: status,
        duplicate_status: duplicate,
        review_status: duplicate === "exact" ? "skipped" : "pending",
        error_message: blocked
          ? "Check source rights, purpose and body"
          : errors.join(", ") || null,
      },
      x.id,
    );
    job[status === "valid" ? "valid_records" : "invalid_records"]++;
    if (duplicate !== "none") job.duplicate_records++;
  }
}
async function draft(q: Query, x: Row, d: Row, j: Row) {
  const r = JSON.parse(x.normalized_data_json),
    { ids } = JSON.parse(x.classification_json);
  const [s] = await q(
    "SELECT * FROM tbl_content_sources WHERE id=? AND status=1 FOR UPDATE",
    d.content_source_id,
  );
  if (
    !s ||
    !s.attribution_text?.trim() ||
    s.reuse_permission !== d.reuse_permission ||
    d.dataset_type !== "corpus" ||
    !ids.category_ids.length
  )
    fail("Check attribution, source rights or category");
  const link = s.reuse_permission === "link_only";
  if (!link && s.reuse_permission !== "permitted") fail("Reuse blocked");
  let prior = 0,
    slug = "import-" + x.id + "-" + x.source_record_key.slice(0, 12),
    recordKey = x.source_record_key;
  if (x.duplicate_status === "update") {
    await authorized(q, j.created_by, "contents.edit");
    const { previous, revision_by } = JSON.parse(x.classification_json);
    if (!revision_by || !previous || link)
      fail("Explicit revision approval required");
    await authorized(q, revision_by, "contents.edit");
    const [old] = await q(
      "SELECT id,slug,content_hash FROM tbl_contents WHERE id=? AND source_id=? AND status='draft' AND visibility='private' AND deleted_at IS NULL FOR UPDATE",
      previous.content_id,
      s.id,
    );
    if (!old || !old.content_hash)
      fail("Only unchanged private imported drafts can be revised");
    const [last] = await q(
      "SELECT id FROM tbl_content_revisions WHERE content_id=? ORDER BY id DESC LIMIT 1",
      old.id,
    );
    const [origin] = await q(
      "SELECT content_hash FROM tbl_imported_content_records WHERE content_id=? ORDER BY id DESC LIMIT 1",
      old.id,
    );
    const [counts] = await q(
      "SELECT (SELECT COUNT(*) FROM tbl_content_revisions WHERE content_id=?) revisions,(SELECT COUNT(*) FROM tbl_imported_content_records WHERE content_id=?) imports",
      old.id,
      old.id,
    );
    if (
      counts.revisions !== counts.imports ||
      last?.id !== previous.revision_id ||
      origin?.content_hash !== old.content_hash
    )
      fail("Draft changed after source import");
    prior = old.id;
    slug = old.slug;
    recordKey = sha(recordKey + "|" + r.content_hash);
  }
  const content_id = await write(
    q,
    {
      title: r.title,
      slug,
      source_id: s.id,
      source_url: r.source_url || d.source_url || "",
      external_id: r.external_id || null,
      canonical_url: r.canonical_url || "",
      author_name: r.author_name || "",
      content_format: link ? "external_link" : "text",
      content: link ? "" : r.content,
      excerpt: link ? "" : r.excerpt || "",
      language_id: r.language_id,
      content_type_id: r.content_type_id,
      ...ids,
      primary_category_id: ids.category_ids[0],
      confirm_title: true,
    },
    j.created_by,
    prior,
  );
  await q("INSERT INTO tbl_imported_content_records SET ?", {
    import_job_id: j.id,
    dataset_id: d.id,
    staging_id: x.id,
    source_record_key: recordKey,
    source_revision: d.source_revision,
    content_hash: r.content_hash,
    content_id,
  });
  await q(
    "UPDATE tbl_import_staging SET review_status='imported',import_job_id=?,error_message=NULL WHERE id=?",
    j.id,
    x.id,
  );
}

async function authorized(q: Query, uid: number, action: string) {
  const [ok] = await q(
    "SELECT a.id FROM tbl_admins a JOIN tbl_admin_roles ar ON ar.admin_id=a.id JOIN tbl_roles r ON r.id=ar.role_id LEFT JOIN tbl_role_permissions rp ON rp.role_id=r.id LEFT JOIN tbl_permissions p ON p.id=rp.permission_id LEFT JOIN tbl_modules m ON m.id=p.module_id WHERE a.id=? AND a.status=1 AND r.status=1 AND ((r.is_system=1 AND r.slug='super-admin') OR (m.status=1 AND p.slug=?)) LIMIT 1",
    uid,
    action,
  );
  if (!ok) fail("Permission revoked");
}
async function batch(q: Query, j: Row) {
  const [c] = await q(
    "SELECT * FROM tbl_data_connectors WHERE id=? AND status='active'",
    j.connector_id,
  );
  if (!c) fail("Connector disabled");
  const timeout = Math.max(
    60,
    Math.min(3600, Number(process.env.INGEST_TIMEOUT) || 900),
  );
  if (j.elapsed > timeout) fail("Job timed out");
  if (
    j.job_type === "sync" &&
    !options.parse(JSON.parse(c.configuration_json)).storage
  )
    fail("Storage permission required");
  if (j.job_type === "sync") {
    await authorized(q, j.created_by, "data-connectors.download");
    const f = await remote(c, true);
    if (!f.unchanged) {
      j.dataset_id = await register(q, c, [f], j.created_by);
      j.total_records = j.processed_records = (
        await q(
          "SELECT record_count FROM tbl_datasets WHERE id=?",
          j.dataset_id,
        )
      )[0].record_count;
    } else
      await q(
        "UPDATE tbl_data_connectors SET last_sync_at=UTC_TIMESTAMP() WHERE id=?",
        c.id,
      );
    return true;
  }
  await authorized(
    q,
    j.created_by,
    "data-datasets." + (j.job_type === "import" ? "import" : "classify"),
  );
  const [d] = await q("SELECT * FROM tbl_datasets WHERE id=?", j.dataset_id);
  if (
    d.content_source_id !== c.content_source_id ||
    !JSON.parse(c.configuration_json).storage
  )
    fail("Source changed or storage approval revoked");
  const rows = await q(
    "SELECT * FROM tbl_import_staging WHERE dataset_id=? AND row_number>? ORDER BY row_number LIMIT ? FOR UPDATE",
    d.id,
    j.processed_records,
    Math.min(25, Math.max(1, Number(process.env.INGEST_BATCH) || 10)),
  );
  if (j.job_type === "import") {
    await authorized(q, j.created_by, "contents.create");
    for (const x of rows) {
      j[
        x.validation_status === "valid" ? "valid_records" : "invalid_records"
      ]++;
      if (x.duplicate_status !== "none") j.duplicate_records++;
      if (x.review_status !== "approved" || x.validation_status !== "valid") {
        j.skipped_records++;
        continue;
      }
      await q("SAVEPOINT draft_row");
      try {
        await draft(q, x, d, j);
        j.imported_records++;
      } catch (e: any) {
        if (e.code === "ER_LOCK_DEADLOCK") throw e;
        await q("ROLLBACK TO SAVEPOINT draft_row");
        const msg =
          e.status === 409 || e.code === "ER_DUP_ENTRY"
            ? "Duplicate CMS record"
            : "Draft validation or database error";
        await q(
          "UPDATE tbl_import_staging SET error_message=?,review_status='failed',import_job_id=? WHERE id=?",
          msg,
          j.id,
          x.id,
        );
        await q("INSERT INTO tbl_import_logs SET ?", {
          import_job_id: j.id,
          staging_id: x.id,
          event_code: "draft",
          log_level: "error",
          message: msg,
        });
        j.failed_records++;
      }
    }
  } else await stage(q, j, d, rows);
  j.processed_records += rows.length;
  return j.processed_records >= j.total_records;
}
// INGEST_MANUAL_IDS limits manual jobs to listed connectors and keeps schedules paused.
const scope = process.env.INGEST_MANUAL_IDS?.split(",").map(Number);
export function manualAllowed(id: number) {
  return (
    !!process.env.QA_INSTANCE ||
    (scope ? scope.includes(id) : process.env.INGEST_ENABLED === "1")
  );
}
let busy = false;
export async function tick() {
  if (
    busy ||
    (!scope && !process.env.QA_INSTANCE && process.env.INGEST_ENABLED !== "1")
  )
    return;
  busy = true;
  const db = await pool.getConnection().catch(() => null);
  if (!db) {
    busy = false;
    return;
  }
  const q: Query = async (sql, ...args) => (await db.query(sql, args))[0];
  let job: Row | undefined;
  try {
    await db.beginTransaction();
    const [s] = scope
      ? []
      : await q(
          "SELECT * FROM tbl_import_schedules s WHERE status='active' AND s.created_by IS NOT NULL AND next_run_at<=UTC_TIMESTAMP() AND NOT EXISTS (SELECT 1 FROM tbl_import_jobs j WHERE j.active_connector=s.connector_id) ORDER BY next_run_at LIMIT 1 FOR UPDATE",
        );
    if (s) {
      await queue(q, s.connector_id, null, "sync", s.created_by);
      await q(
        "UPDATE tbl_import_schedules SET last_run_at=UTC_TIMESTAMP(),next_run_at=DATE_ADD(UTC_TIMESTAMP(),INTERVAL schedule_expression MINUTE) WHERE id=?",
        s.id,
      );
    }
    [job] = await q(
      "SELECT *,TIMESTAMPDIFF(SECOND,started_at,UTC_TIMESTAMP()) elapsed FROM tbl_import_jobs WHERE status IN ('pending','running') AND available_at<=UTC_TIMESTAMP() " +
        (scope ? "AND connector_id IN (?) " : "") +
        "ORDER BY available_at,id LIMIT 1 FOR UPDATE",
      ...(scope ? [scope] : []),
    );
    if (!job) {
      await db.commit();
      return;
    }
    if (job.status === "pending") {
      await q(
        "UPDATE tbl_import_jobs SET status='running',started_at=COALESCE(started_at,UTC_TIMESTAMP()) WHERE id=?",
        job.id,
      );
      await db.commit();
      return;
    }
    const done = await batch(q, job);
    const {
      processed_records,
      imported_records,
      failed_records,
      skipped_records,
      valid_records,
      invalid_records,
      duplicate_records,
      dataset_id,
      total_records,
    } = job;
    const status = done
      ? failed_records || invalid_records
        ? "completed_with_errors"
        : "completed"
      : "running";
    await q(
      "UPDATE tbl_import_jobs SET ?,available_at=UTC_TIMESTAMP(),completed_at=IF(?,UTC_TIMESTAMP(),NULL) WHERE id=?",
      {
        status,
        processed_records,
        imported_records,
        failed_records,
        skipped_records,
        valid_records,
        invalid_records,
        duplicate_records,
        dataset_id,
        total_records,
        last_error: null,
      },
      done,
      job.id,
    );
    if (done)
      await q("INSERT INTO tbl_import_logs SET ?", {
        import_job_id: job.id,
        log_level: "info",
        event_code: job.job_type,
        message: status,
      });
    await db.commit();
  } catch (e: any) {
    await db.rollback();
    if (job) {
      const msg = e.status
        ? String(e.message).slice(0, 180)
        : "Processing failed. Verify source, mapping and service availability.";
      await q(
        "UPDATE tbl_import_jobs SET status=IF(attempts>=? OR ?,'failed','pending'),attempts=attempts+1,last_error=?,available_at=DATE_ADD(UTC_TIMESTAMP(),INTERVAL 60 SECOND) WHERE id=? AND status='running'",
        Math.min(4, Number(process.env.INGEST_RETRIES) || 2),
        [422, 429].includes(e.status),
        msg,
        job.id,
      );
      await q("INSERT INTO tbl_import_logs SET ?", {
        import_job_id: job.id,
        event_code: "worker",
        log_level: "error",
        message: msg,
      });
    }
  } finally {
    db.release();
    busy = false;
  }
}
