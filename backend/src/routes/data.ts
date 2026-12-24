import { reviewSchema, reviewedRow } from "../services/markdown";
import { Request } from "express";
import { z } from "zod";
import { Context } from "../services/library";
import { Row, fail, slug, id, maps, mappingTable } from "../services/editorial";
import {
  ml,
  manualAllowed,
  register,
  queue,
  classify,
  masters,
  targets,
  store,
  sha,
} from "../services/ingestion";
import { options, remote, safeName } from "../services/providers";
const areas: Record<string, string[]> = {
  "data-connectors": ["data_connectors", "connectors"],
  datasets: ["datasets", "datasets"],
  "import-staging": ["import_staging", "staging"],
  "import-jobs": ["import_jobs", "import-history"],
  "classification-rules": ["classification_rules", "classification-rules"],
  "import-schedules": ["import_schedules", "schedules"],
  "dataset-exports": ["dataset_exports", "exports"],
  "import-logs": ["import_logs", "error-logs"],
  "data-dashboard": ["", "dashboard"],
};
export const dataArea = (k: string) => Object.hasOwn(areas, k);
const ids = z.array(id).max(100),
  name = z.string().trim().min(2).max(150),
  status = z.enum(["active", "disabled"]).default("active");
const connector = z.strictObject({
  name,
  slug: slug.max(160),
  content_source_id: id,
  connector_type: z.enum([
    "local",
    "github",
    "huggingface",
    "kaggle",
    "rss",
    "api",
  ]),
  configuration: options,
  credential_reference: z
    .string()
    .regex(/^[A-Z][A-Z0-9_]{0,39}$/)
    .nullable()
    .optional(),
  status,
});
const rule = z.strictObject({
  name,
  category_id: id,
  subcategory_id: id.nullish(),
  interest_id: id.nullish(),
  language_id: id.nullish(),
  keyword: z
    .string()
    .trim()
    .min(3)
    .max(100)
    .regex(/[\p{L}\p{N}]{3}/u),
  priority: z.number().int().min(0).max(1000),
  weight: z.number().min(0.01).max(1),
  match_type: z.enum(["word", "phrase"]),
  status,
});
const mapping = z.strictObject({
  source_column: z.string().max(200),
  target_field: z.enum(targets),
  transform_rule: z.enum(["trim", "lower", "upper"]).default("trim"),
  default_value: z.string().max(500).default(""),
  is_required: z.boolean().default(false),
});
export const csvCell = (x: unknown) => {
  const s = String(x ?? "");
  return (
    '"' +
    (/^[\s\p{Cc}]*[=+\-@]|^[\t\r\n]/u.test(s) ? "'" : "") +
    s.replaceAll('"', '""') +
    '"'
  );
};
async function approvedFeatures(q: Context["q"], purpose: string) {
  const records: Row[] = await q(
    "SELECT x.normalized_data_json,x.classification_json,d.content_source_id,d.source_revision,x.id FROM tbl_import_staging x JOIN tbl_datasets d ON d.id=x.dataset_id JOIN tbl_data_connectors a ON a.id=d.connector_id JOIN tbl_content_sources s ON s.id=d.content_source_id WHERE d.dataset_type=? AND x.review_status='approved' AND x.validation_status='valid' AND x.duplicate_status='none' AND d.reuse_permission='permitted' AND s.reuse_permission='permitted' AND s.status=1 AND a.status='active' AND a.content_source_id=d.content_source_id AND JSON_VALUE(a.configuration_json,'$.purpose')=d.dataset_type AND JSON_VALUE(d.settings,'$.defaults.ml')=1 AND JSON_VALUE(a.configuration_json,'$.ml')=1 AND JSON_VALUE(a.configuration_json,'$.storage')=1 AND NOT EXISTS(SELECT 1 FROM tbl_import_staging y JOIN tbl_datasets other ON other.id=y.dataset_id WHERE other.dataset_type<>d.dataset_type AND y.review_status IN ('approved','imported') AND JSON_VALUE(y.normalized_data_json,'$.content_hash')=JSON_VALUE(x.normalized_data_json,'$.content_hash')) ORDER BY x.id LIMIT 501",
    purpose,
  );
  const taxonomy = await masters(q);
  const hashes = new Set<string>();
  return records.flatMap((row) => {
    const r = JSON.parse(row.normalized_data_json),
      { ids } = JSON.parse(row.classification_json);
    const language = taxonomy.language.find((x: Row) => x.id === r.language_id);
    if (
      !language ||
      !r.content ||
      !ids.category_ids.length ||
      hashes.has(r.content_hash) ||
      !taxonomy.content_type.some((x: Row) => x.id === r.content_type_id)
    )
      return [];
    for (const k of [
      "category",
      "subcategory",
      "profession",
      "interest",
      "tag",
    ])
      for (const id of ids[k + "_ids"]) {
        const label = taxonomy[k].find((t: Row) => t.id === id);
        if (
          !label ||
          (k === "subcategory" && !ids.category_ids.includes(label.category_id))
        )
          return [];
      }
    hashes.add(r.content_hash);
    return [
      {
        content_id: null,
        staging_id: row.id,
        title: r.title,
        excerpt: r.excerpt || "",
        plain_text: r.content,
        language_code: language.language_code,
        content_type_id: r.content_type_id,
        source_id: row.content_source_id,
        published_at: r.published_at || null,
        word_count: r.word_count,
        reading_time: r.reading_time,
        content_hash: r.content_hash,
        source_revision: row.source_revision,
        ...ids,
      },
    ];
  });
}
export async function data(req: Request, ctx: Context) {
  const { guard, q, uid, save, audit } = ctx,
    [area, k, sub] = req.path.slice(1).split("/"),
    b = req.body || {},
    method = req.method;
  const [table, perm] = areas[area],
    t = "tbl_" + table;
  const key = k && /^\d+$/.test(k) ? id.parse(+k) : 0,
    post = method === "POST",
    get = method === "GET";
  const offset =
    (z.coerce
      .number()
      .int()
      .positive()
      .max(100000)
      .parse(req.query.page || 1) -
      1) *
    50;
  const one = async (sql: string, ...args: any[]) =>
    (await q(sql, ...args))[0] || fail("Not found", 404);
  const check = (action: string) => guard("data-" + perm + "." + action);
  check("view");
  if (get && area === "data-connectors" && k === "github-markdown") {
    check("download");
    const identifier = z
      .string()
      .regex(/^[\w.-]+\/[\w.-]+$/)
      .parse(req.query.repo);
    const revision = z
      .string()
      .regex(/^[a-f0-9]{40}$/)
      .parse(req.query.ref);
    const file = z.string().max(250).regex(/\.md$/i).parse(req.query.file);
    const f = await remote(
      {
        connector_type: "github",
        configuration_json: JSON.stringify({
          identifier,
          revision,
          file,
          bytes: 1000000,
        }),
      },
      true,
    );
    const text = f.bytes.toString("utf8");
    const headings = text
      .split(/\r?\n/)
      .filter((line: string) => /^#{1,4} .{4,200}$/.test(line))
      .slice(0, 80);
    const links = Array.from(
      text.matchAll(/\((https:\/\/[\w.-]+\/[\w./-]*)\)/gi),
      (m: any) => m[1],
    ).slice(0, 100);
    return save({
      repo: identifier,
      revision,
      path: file,
      digest: sha(f.bytes),
      headings,
      links,
    });
  }
  if (post && area === "data-connectors" && k === "github-review") {
    check("download");
    guard("data-datasets.view");
    const review = reviewSchema.parse(b);
    const file = await remote(
      {
        connector_type: "github",
        configuration_json: JSON.stringify({
          identifier: review.repo,
          revision: review.revision,
          file: review.path,
        }),
      },
      true,
    );
    const row = reviewedRow(review, file.bytes);
    const [result] = await classify(q, [row], {});
    const r = result.record;
    const matches = await q(
      "SELECT id FROM tbl_contents WHERE content_hash=? OR canonical_hash=? OR external_id=? OR normalized_title=? OR source_url=? LIMIT 1",
      r.content_hash,
      sha(r.canonical_url),
      r.external_id,
      r.title.toLowerCase(),
      r.source_url,
    );
    const staged = await q(
      "SELECT id FROM tbl_import_staging WHERE JSON_VALUE(normalized_data_json,'$.external_id')=? OR JSON_VALUE(normalized_data_json,'$.content_hash')=? LIMIT 1",
      r.external_id,
      r.content_hash,
    );
    const labels = await masters(q);
    const mapped: Row = {};
    for (const key of [
      "category",
      "subcategory",
      "interest",
      "profession",
      "tag",
    ])
      mapped[key] = labels[key]
        .filter((x: Row) => result.ids[key + "_ids"].includes(x.id))
        .map((x: Row) => x.name);
    return save({
      row,
      mapped,
      revision: file.revision,
      repo: review.repo,
      path: review.path,
      license: review.license,
      errors: result.errors,
      duplicate:
        matches.length || staged.length
          ? "match"
          : result.near.length
            ? "near"
            : "none",
    });
  }
  if (get && area === "data-connectors" && k === "github-preview") {
    check("download");
    const identifier = z
      .string()
      .max(200)
      .parse(req.query.repo)
      .trim()
      .replace(/\/$/, "");
    const revision = z
      .string()
      .max(120)
      .parse(req.query.ref || "");
    const c = {
      connector_type: "github",
      configuration_json: JSON.stringify({ identifier, revision }),
    };
    return save(await remote(c));
  }
  if (!get)
    await audit(
      uid,
      method + " " + (sub || k || "create").slice(0, 35),
      area,
      key || null,
    );
  if (get && area === "data-dashboard")
    return save({
      metrics: await one(
        "SELECT (SELECT COUNT(*) FROM tbl_data_connectors) connectors,(SELECT COUNT(DISTINCT content_source_id) FROM tbl_data_connectors WHERE last_sync_at IS NOT NULL) connected,(SELECT MAX(last_sync_at) FROM tbl_data_connectors) last_sync,(SELECT COUNT(*) FROM tbl_datasets) datasets,(SELECT COUNT(*) FROM tbl_import_schedules WHERE status='active') schedules,(SELECT COUNT(*) FROM tbl_imported_content_records) imported,(SELECT COUNT(*) FROM tbl_imported_content_records i JOIN tbl_contents c ON i.content_id=c.id WHERE c.status='draft') drafts,(SELECT COUNT(*) FROM tbl_import_jobs WHERE status IN ('failed','completed_with_errors')) failures,COUNT(*) staged,COUNT(IF(validation_status='valid',1,NULL)) valid,COUNT(IF(review_status='pending',1,NULL)) pending,COUNT(IF(duplicate_status!='none',1,NULL)) duplicates FROM tbl_import_staging",
      ),
      sources: await q(
        "SELECT s.name,COUNT(*) imported FROM tbl_imported_content_records i JOIN tbl_datasets d ON d.id=i.dataset_id JOIN tbl_content_sources s ON s.id=d.content_source_id GROUP BY s.id,s.name",
      ),
      jobs: await q("SELECT * FROM tbl_import_jobs ORDER BY id DESC LIMIT 6"),
    });
  if (
    get &&
    k === "options" &&
    [
      "datasets",
      "classification-rules",
      "data-connectors",
      "import-staging",
    ].includes(area)
  )
    return save({
      taxonomy: await masters(q),
      sources: await q(
        "SELECT id,name,license_name,reuse_permission FROM tbl_content_sources WHERE status=1",
      ),
      targets,
    });
  if (
    area === "data-connectors" &&
    post &&
    key &&
    ["test", "discover", "sync"].includes(sub)
  ) {
    check("download");
    const c = await one(
      "SELECT * FROM tbl_data_connectors WHERE id=? AND status='active'",
      key,
    );
    if (sub === "sync") {
      if (!manualAllowed(key))
        fail("Import worker paused by server configuration", 503);
      if (
        !JSON.parse(c.configuration_json).storage ||
        c.connector_type === "local"
      )
        fail("Confirm storage rights and select remote source");
      return save({ id: await queue(q, key, null, "sync", uid) });
    }
    const r = await remote(c);
    if (r.bytes) {
      const p = await ml("data/preview", {
        name: r.name,
        data: r.bytes.toString("base64"),
        limit: 20,
      });
      return save({ title: p.title, columns: p.columns, rows: p.rows });
    }
    return save(r);
  }
  if (
    ["classification-rules", "data-connectors", "import-schedules"].includes(
      area,
    ) &&
    !get
  ) {
    check("manage");
    if (area === "classification-rules" && post && k === "test")
      return save(
        await classify(
          q,
          [{ title: "Test", content: z.string().max(5000).parse(b.text) }],
          b.defaults ? options.parse(b.defaults) : {},
        ),
      );
    if (method === "DELETE" && key) {
      await q("UPDATE " + t + " SET status='disabled' WHERE id=?", key);
      if (area === "data-connectors")
        await q(
          "UPDATE tbl_import_schedules SET status='disabled' WHERE connector_id=?",
          key,
        );
      return save({});
    }
    if (!((post && !k) || (method === "PATCH" && key))) fail("Invalid action");
    let values: Row;
    if (area === "data-connectors") {
      const { configuration, ...v } = connector.parse(b);
      if (
        key &&
        (
          await q(
            "SELECT id FROM tbl_import_jobs WHERE active_connector=?",
            key,
          )
        ).length
      )
        fail("Stop active job first");
      if (
        v.credential_reference ||
        (key &&
          (
            await one(
              "SELECT credential_reference FROM tbl_data_connectors WHERE id=?",
              key,
            )
          ).credential_reference)
      )
        check("credentials");
      if (
        /(token|secret|password|api[_-]?key|authorization)/i.test(
          JSON.stringify(configuration.query),
        ) ||
        /[?#@]/.test(configuration.identifier)
      )
        fail("Use server references and clean identifiers");
      if (
        ["reference", "research"].includes(configuration.purpose) &&
        configuration.ml
      )
        fail("Restricted source");
      if (
        /^((https:\/\/github.com\/)?(Lsilotto\/FinRAG-QA|preetham789\/finance-rag))$/i.test(
          configuration.identifier,
        ) &&
        !["benchmark", "reference"].includes(configuration.purpose)
      )
        fail("Evaluation or reference only");
      values = {
        ...v,
        configuration_json: JSON.stringify(configuration),
        validators: null,
        updated_by: uid,
        ...(key ? {} : { created_by: uid }),
      };
    } else if (area === "classification-rules") values = rule.parse(b);
    else {
      const v = z
        .strictObject({
          connector_id: id,
          frequency: z.enum(["manual", "hourly", "daily", "weekly", "custom"]),
          minutes: z.number().int().min(15).max(43200).optional(),
          enabled: z.boolean(),
        })
        .parse(b);
      const minutes = {
        manual: 0,
        hourly: 60,
        daily: 1440,
        weekly: 10080,
        custom: v.minutes || 60,
      }[v.frequency];
      const active = !!minutes && v.enabled;
      if (active) {
        if (!process.env.QA_INSTANCE && process.env.INGEST_ENABLED !== "1")
          fail("Import worker paused by server configuration", 503);
        guard("data-connectors.download");
        const c = await one(
          "SELECT * FROM tbl_data_connectors WHERE id=?",
          v.connector_id,
        );
        if (
          !JSON.parse(c.configuration_json).storage ||
          c.status !== "active" ||
          c.connector_type === "local"
        )
          fail("Check connector and storage approval");
      }
      values = {
        connector_id: v.connector_id,
        frequency: v.frequency,
        schedule_expression: minutes,
        status: active ? "active" : "disabled",
        next_run_at: active ? new Date(Date.now() + minutes * 60000) : null,
        created_by: uid,
      };
    }
    if (key) {
      await q("UPDATE " + t + " SET ? WHERE id=?", values, key);
      return save({ id: key });
    }
    return save({
      id: (await q("INSERT INTO " + t + " SET ?", values)).insertId,
    });
  }
  if (area === "datasets") {
    if (k === "upload" && post) {
      check("upload");
      const c = await one(
        "SELECT * FROM tbl_data_connectors WHERE connector_type='local' AND id=?",
        id.parse(b.connector_id),
      );
      const files = z
        .array(z.object({ name: z.string(), data: z.base64().max(6800000) }))
        .min(1)
        .max(10)
        .parse(b.files);
      return save({
        id: await register(
          q,
          c,
          files.map((f) => ({
            name: safeName(f.name),
            bytes: Buffer.from(f.data, "base64"),
          })),
          uid,
        ),
      });
    }
    if (key) {
      const d = await one("SELECT * FROM tbl_datasets WHERE id=?", key);
      if (get && sub === "files")
        return save(
          await q(
            "SELECT original_filename,file_format,file_size,record_count,checksum FROM tbl_dataset_files WHERE dataset_id=?",
            key,
          ),
        );
      if (get && sub === "preview")
        return save({
          dataset: d,
          summary: await one(
            "SELECT COUNT(*) total,COUNT(IF(validation_status='valid',1,NULL)) valid,COUNT(IF(validation_status='invalid',1,NULL)) invalid,COUNT(IF(validation_status='blocked',1,NULL)) blocked,COUNT(IF(duplicate_status IN ('exact','near','update'),1,NULL)) duplicates,COUNT(IF(review_status='approved',1,NULL)) ready,COUNT(IF(review_status='pending',1,NULL)) pending,COUNT(IF(review_status='imported',1,NULL)) imported FROM tbl_import_staging WHERE dataset_id=?",
            key,
          ),
          mappings: await q(
            "SELECT * FROM tbl_dataset_column_mappings WHERE dataset_id=?",
            key,
          ),
          rows: (
            await q(
              "SELECT raw_data_json FROM tbl_import_staging WHERE dataset_id=? ORDER BY row_number LIMIT ?",
              key,
              z.coerce
                .number()
                .int()
                .min(1)
                .max(50)
                .parse(req.query.size || 20),
            )
          ).map((r: Row) => JSON.parse(r.raw_data_json)),
        });
      if (!get) {
        if (
          await q(
            "SELECT id FROM tbl_import_jobs WHERE active_connector=?",
            d.connector_id,
          ).then((x) => x.length)
        )
          fail("Job already active");
        if (sub === "mappings" && method === "PUT") {
          check("map");
          if (
            (
              await q(
                "SELECT id FROM tbl_import_staging WHERE dataset_id=? AND review_status IN ('approved','imported') LIMIT 1",
                key,
              )
            ).length
          )
            fail("Already reviewed");
          const fields = z
            .array(mapping)
            .min(1)
            .max(targets.length)
            .parse(b.fields);
          await q(
            "DELETE FROM tbl_dataset_column_mappings WHERE dataset_id=?",
            key,
          );
          for (const f of fields)
            await q("INSERT INTO tbl_dataset_column_mappings SET ?", {
              ...f,
              dataset_id: key,
            });
          await q(
            "UPDATE tbl_import_staging SET validation_status='raw',review_status='pending' WHERE dataset_id=?",
            key,
          );
          return save({});
        }
        if (post && ["validate", "classify", "import"].includes(sub)) {
          check(sub === "import" ? "import" : "classify");
          if (!manualAllowed(d.connector_id))
            fail("Import worker paused by server configuration", 503);
          if (sub === "import") {
            guard("contents.create");
            if (d.dataset_type !== "corpus")
              fail("Only corpus datasets can enter the CMS");
            if (b.confirm !== true) fail("Confirm draft creation");
            const eligible = await one(
              "SELECT COUNT(*) n,COUNT(IF(duplicate_status='update',1,NULL)) revisions FROM tbl_import_staging WHERE dataset_id=? AND review_status='approved' AND validation_status='valid'",
              key,
            );
            if (!eligible.n) fail("Approve valid records before import");
            if (eligible.revisions) guard("contents.edit");
          } else {
            if (
              !(
                await q(
                  "SELECT id FROM tbl_dataset_column_mappings WHERE dataset_id=?",
                  key,
                )
              ).length
            )
              fail("Save mappings first");
            if (
              (
                await q(
                  "SELECT id FROM tbl_import_staging WHERE dataset_id=? AND review_status IN ('approved','imported') LIMIT 1",
                  key,
                )
              ).length
            )
              fail("Already reviewed");
          }
          return save({
            id: await queue(q, d.connector_id, key, sub, uid, d.record_count),
          });
        }
      }
    }
  }
  if (area === "import-staging" && !get) {
    check("review");
    const keys = k === "bulk-review" ? ids.parse(b.ids) : [id.parse(key)];
    for (const n of keys) {
      const x = await one(
        "SELECT * FROM tbl_import_staging WHERE id=? FOR UPDATE",
        n,
      );
      if (
        x.review_status === "imported" ||
        (
          await q(
            "SELECT id FROM tbl_import_jobs WHERE dataset_id=? AND status IN ('pending','running','paused')",
            x.dataset_id,
          )
        ).length
      )
        fail("Locked");
      if (method === "PATCH") {
        const overrides = z
          .strictObject({
            category_ids: ids,
            subcategory_ids: ids,
            interest_ids: ids,
            profession_ids: ids,
            tag_ids: ids,
          })
          .parse(b);
        await q(
          "UPDATE tbl_import_staging SET classification_json=?,review_status='pending' WHERE id=?",
          JSON.stringify({
            ...JSON.parse(x.classification_json),
            ids: overrides,
            override: uid,
          }),
          n,
        );
      } else if (post) {
        if (sub === "approve" && x.duplicate_status === "update") {
          guard("contents.edit");
          if (
            b.revise !== true ||
            x.validation_status !== "valid" ||
            !JSON.parse(x.classification_json).ids.category_ids.length
          )
            fail("Confirm revision and review taxonomy");
          await q(
            "UPDATE tbl_import_staging SET review_status='approved',classification_json=? WHERE id=?",
            JSON.stringify({
              ...JSON.parse(x.classification_json),
              revision_by: uid,
            }),
            n,
          );
          continue;
        }
        const action = z
          .enum(["approve", "reject"])
          .parse(k === "bulk-review" ? b.action : sub);
        if (
          action === "approve" &&
          (x.validation_status !== "valid" ||
            ["exact", "update"].includes(x.duplicate_status) ||
            !JSON.parse(x.classification_json).ids.category_ids.length)
        )
          fail("Resolve validation, classification or duplicate first");
        await q(
          "UPDATE tbl_import_staging SET review_status=? WHERE id=?",
          action === "approve" ? "approved" : "rejected",
          n,
        );
      } else fail("Invalid action");
    }
    return save({});
  }
  if (area === "import-jobs" && key) {
    const j = await one(
      "SELECT * FROM tbl_import_jobs WHERE id=?" + (post ? " FOR UPDATE" : ""),
      key,
    );
    if (post) {
      check("cancel");
      const next: Row = {
        cancel: "cancelled",
        pause: "paused",
        resume: "pending",
        retry: "pending",
      };
      if (
        !Object.hasOwn(next, sub) ||
        !(
          {
            cancel: ["running", "pending", "paused"],
            pause: ["pending", "running"],
            retry: ["failed", "cancelled"],
            resume: ["paused"],
          } as Row
        )[sub].includes(j.status)
      )
        fail("Invalid job transition");
      await q(
        "UPDATE tbl_import_jobs SET status=?,started_at=NULL,attempts=0,available_at=UTC_TIMESTAMP() WHERE id=? AND status=?",
        next[sub],
        key,
        j.status,
      );
      return save({});
    }
    if (get && sub === "logs")
      return save(
        await q(
          "SELECT * FROM tbl_import_logs WHERE import_job_id=? LIMIT 50 OFFSET ?",
          key,
          offset,
        ),
      );
    if (get && ["records", "error-report"].includes(sub)) {
      guard("data-staging.view");
      return save(
        await q(
          "SELECT s.id,s.row_number,s.validation_status,s.review_status,s.duplicate_status,s.error_message,i.content_id FROM tbl_import_staging s LEFT JOIN tbl_imported_content_records i ON i.staging_id=s.id WHERE s.dataset_id=? " +
            (sub === "error-report"
              ? "AND s.error_message IS NOT NULL LIMIT 1000"
              : "ORDER BY row_number LIMIT 50 OFFSET " + offset),
          j.dataset_id,
        ),
      );
    }
  }

  if (area === "dataset-exports") {
    if (post) {
      check("export");
      const { purpose, format } = z
        .object({
          purpose: z.enum([
            "corpus",
            "classification",
            "evaluation",
            "benchmark",
          ]),
          format: z.enum(["csv", "jsonl"]),
        })
        .parse(b);
      const rows =
        purpose !== "corpus"
          ? await approvedFeatures(q, purpose)
          : await q(
              "SELECT c.id content_id,c.title,c.excerpt,c.plain_text,l.language_code,c.content_type_id,c.source_id,c.published_at,c.word_count,c.reading_time,c.content_hash,i.source_revision FROM tbl_imported_content_records i JOIN tbl_contents c ON c.id=i.content_id JOIN tbl_languages l ON l.id=c.language_id JOIN tbl_content_sources s ON s.id=c.source_id JOIN tbl_datasets d ON d.id=i.dataset_id JOIN tbl_data_connectors a ON a.id=d.connector_id WHERE d.dataset_type=? AND a.content_source_id=d.content_source_id AND JSON_VALUE(a.configuration_json,'$.purpose')='corpus' AND JSON_VALUE(a.configuration_json,'$.storage')=1 AND NOT EXISTS (SELECT 1 FROM tbl_import_staging y JOIN tbl_datasets other ON other.id=y.dataset_id WHERE other.dataset_type IN ('evaluation','benchmark') AND y.review_status='approved' AND JSON_VALUE(y.normalized_data_json,'$.content_hash')=c.content_hash) AND c.status='published' AND c.visibility='public' AND c.deleted_at IS NULL AND c.published_at<=UTC_TIMESTAMP() AND c.source_id=d.content_source_id AND c.content_hash=i.content_hash AND s.reuse_permission='permitted' AND s.status=1 AND a.status='active' AND JSON_VALUE(d.settings,'$.defaults.ml')=1 AND JSON_VALUE(a.configuration_json,'$.ml')=1 ORDER BY c.id LIMIT 501",
              purpose,
            );
      if (!rows.length || rows.length > 500)
        fail(
          "Requires 1–500 eligible records with explicit ML authorization for this purpose",
        );
      if (purpose === "corpus")
        for (const [k, t] of Object.entries(maps))
          if (k !== "media") {
            const links = await q(
              "SELECT content_id," +
                k +
                "_id ref FROM " +
                mappingTable(t) +
                " WHERE content_id IN (?) ORDER BY ref",
              rows.map((x: Row) => x.content_id),
            );
            for (const r of rows)
              r[k + "_ids"] = links
                .filter((x: Row) => x.content_id === r.content_id)
                .map((x: Row) => x.ref);
          }
      const bytes = Buffer.from(
        (format === "csv"
          ? [
              Object.keys(rows[0]).join(","),
              ...rows.map((r: Row) => Object.values(r).map(csvCell).join(",")),
            ]
          : rows.map((r: Row) => JSON.stringify(r))
        ).join("\n") + "\n",
      );
      if (bytes.length > 8000000) fail("Export exceeds 8 MB");
      const manifest = {
        purpose,
        format,
        version: sha(bytes),
        timestamp: new Date().toISOString(),
        count: rows.length,
        checksum: sha(bytes),
        filters:
          purpose === "corpus"
            ? "published public authorized unchanged"
            : "approved staging, active taxonomy, exact purpose and processing rights",
      };
      return save({
        id: (
          await q("INSERT INTO tbl_dataset_exports SET ?", {
            purpose,
            filename: await store(bytes),
            manifest: JSON.stringify(manifest),
            created_by: uid,
          })
        ).insertId,
        manifest,
        data: bytes.toString(),
      });
    }
  }
  if (get && table) {
    if (area === "import-schedules") {
      const result = await q(
        "SELECT s.*,j.status last_result,j.imported_records,j.last_error FROM tbl_import_schedules s LEFT JOIN tbl_import_jobs j ON j.id=(SELECT MAX(id) FROM tbl_import_jobs WHERE connector_id=s.connector_id AND job_type='sync') " +
          (key ? "WHERE s.id=" + key : "") +
          " ORDER BY s.id DESC LIMIT 50 OFFSET ?",
        offset,
      );
      return save(key ? result[0] || fail("Not found", 404) : result);
    }
    const filter =
      area === "import-staging" && req.query.dataset_id
        ? " WHERE dataset_id=" + id.parse(+String(req.query.dataset_id))
        : "";
    const rows = key
      ? [await one("SELECT * FROM " + t + " WHERE id=?", key)]
      : await q(
          "SELECT * FROM " + t + filter + " ORDER BY id DESC LIMIT 50 OFFSET ?",
          offset,
        );
    for (const r of rows) {
      delete r.credential_reference;
      delete r.validators;
      delete r.filename;
    }
    return save(key ? rows[0] : rows);
  }
  fail("Unknown endpoint", 404);
}
