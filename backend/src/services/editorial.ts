import { z } from "zod";
import sanitize from "sanitize-html";
import { decode, escape } from "he";
import { createHash } from "node:crypto";
import { pool } from "./health";
import { env } from "../config/env";
export type Row = Record<string, any>;
export type Query = (sql: string, ...p: any[]) => Promise<any>;
export function fail(message: string, status = 422): never {
  throw Object.assign(Error(message), { status });
}
export const id = z.number().int().positive().max(2147483647);
export const flag = z.union([z.literal(0), z.literal(1)]);
export const slug = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
  .max(190);
export const url = z
  .string()
  .trim()
  .max(2048)
  .refine((v) => {
    if (!v) return true;
    try {
      const u = new URL(v);
      return (
        ["http:", "https:"].includes(u.protocol) && !u.username && !u.password
      );
    } catch {
      return false;
    }
  });
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const normalize = (s: string) =>
  s.normalize("NFKC").toLowerCase().trim().replace(/\s+/g, " ");
const ids = z.array(id).max(500).default([]);
const weight = z
  .record(z.string().regex(/^[1-9]\d*$/), z.number().min(0).max(1))
  .default({});
const fields = z.object({
  title: z.string().trim().min(1).max(300),
  slug,
  excerpt: z.string().max(5000).default(""),
  content: z.string().max(500000).default(""),
  content_type_id: id,
  language_id: id,
  source_id: id,
  external_id: z.string().trim().max(190).nullish(),
  source_url: url.default(""),
  canonical_url: url.default(""),
  author_name: z.string().max(150).default(""),
  thumbnail_media_id: id.nullish(),
  content_format: z
    .enum(["text", "html", "markdown", "video", "document", "external_link"])
    .default("html"),
  meta_title: z.string().max(200).default(""),
  meta_description: z.string().max(500).default(""),
  visibility: z.enum(["private", "public"]).default("private"),
  is_featured: flag.default(0),
  is_editor_pick: flag.default(0),
  metadata: z
    .object({
      provider: z.string().max(100).optional(),
      video_url: url.optional(),
      duration: z.number().int().positive().optional(),
      difficulty: z.enum(["beginner", "intermediate", "advanced"]).optional(),
      prerequisites: z.string().max(2000).optional(),
      organization: z.string().max(200).optional(),
      publication_date: z.iso.date().optional(),
      period: z.string().max(100).optional(),
    })
    .default({}),
  category_ids: ids,
  subcategory_ids: ids,
  interest_ids: ids,
  profession_ids: ids,
  tag_ids: ids,
  media_ids: ids,
  primary_category_id: id.nullish(),
  interest_weights: weight,
  profession_weights: weight,
});
export function mappingTable(suffix: string) {
  return suffix === "categories" && process.env.CMS_RECOVERED_CATEGORIES === "1"
    ? "tbl_content_categories_recovered"
    : "tbl_content_" + suffix;
}
export const maps: Record<string, string> = {
  category: "categories",
  subcategory: "subcategories",
  interest: "interests",
  profession: "professions",
  tag: "tags",
  media: "media",
};
export const fileBase =
  process.env.CMS_API_ORIGIN || "http://localhost:" + env.PORT;
export const imagePath = fileBase + "/api/v1/admin/media/";
export const visible =
  "c.deleted_at IS NULL AND c.status='published' AND c.visibility='public' AND c.published_at<=UTC_TIMESTAMP() AND s.status=1 AND (s.reuse_permission='permitted' OR (c.content_format='external_link' AND c.source_url<>'' AND s.attribution_text<>'' AND c.content='' AND c.excerpt='' AND c.thumbnail_media_id IS NULL AND NOT EXISTS(SELECT 1 FROM tbl_content_media cm WHERE cm.content_id=c.id)))";
export const joins =
  " FROM tbl_contents c JOIN tbl_content_sources s ON s.id=c.source_id JOIN tbl_content_types t ON t.id=c.content_type_id JOIN tbl_languages l ON l.id=c.language_id LEFT JOIN tbl_admins a ON c.created_by=a.id ";
export const dates = [
  "scheduled_at",
  "published_at",
  "created_at",
  "updated_at",
  "reviewed_at",
]
  .map((k) => "DATE_FORMAT(c." + k + ",'%Y-%m-%dT%H:%i:%sZ') " + k)
  .join(",");
export async function detail(q: Query, key: number, lock = false) {
  const [r] = await q(
    "SELECT c.*," +
      dates +
      ",s.name source,s.reuse_permission,s.attribution_text,l.language_code,t.slug type_slug,t.name type_name,a.name creator" +
      joins +
      "WHERE c.id=? AND c.deleted_at IS NULL" +
      (lock ? " FOR UPDATE" : ""),
    key,
  );
  if (!r) fail("Content not found", 404);
  r.metadata =
    typeof r.metadata === "string" ? JSON.parse(r.metadata) : r.metadata;
  r.primary_category_id = null;
  for (const [k, n] of Object.entries(maps)) {
    const rows = await q(
      "SELECT * FROM " + mappingTable(n) + " WHERE content_id=? ORDER BY id",
      key,
    );
    r[k + "_ids"] = rows.map((x: Row) => x[k + "_id"]);
    if (k === "category")
      r.primary_category_id =
        rows.find((x: Row) => x.is_primary)?.category_id ?? null;
    if (k === "interest" || k === "profession")
      r[k + "_weights"] = Object.fromEntries(
        rows.map((x: Row) => [x[k + "_id"], Number(x.relevance_weight)]),
      );
  }
  return r;
}
export async function snapshot(q: Query, key: number, uid: number) {
  const row = await detail(q, key);
  const [{ n }] = await q(
    "SELECT COALESCE(MAX(revision_number),0)+1 n FROM tbl_content_revisions WHERE content_id=?",
    key,
  );
  await q(
    "INSERT INTO tbl_content_revisions(content_id,revision_number,snapshot_json,created_by) VALUES(?,?,?,?)",
    key,
    n,
    JSON.stringify(row),
    uid,
  );
}
async function validate(q: Query, r: Row, ready = false) {
  const [info] = await q(
    "SELECT t.slug,s.reuse_permission,s.attribution_text FROM tbl_content_types t JOIN tbl_languages l ON l.id=? JOIN tbl_content_sources s ON s.id=? WHERE t.id=? AND t.status=1 AND l.status=1 AND s.status=1",
    r.language_id,
    r.source_id,
    r.content_type_id,
  );
  if (!info) fail("Select an active type, language and source");
  if (r.primary_category_id && !r.category_ids.includes(r.primary_category_id))
    fail("Primary category must be selected");
  if (ready && !r.primary_category_id) fail("Choose one primary category");
  for (const [k, n] of Object.entries(maps)) {
    const values = r[k + "_ids"];
    if (k === "media" || !values.length) continue;
    const rows = await q(
      "SELECT * FROM tbl_" + n + " WHERE status=1 AND id IN (?)",
      values,
    );
    if (rows.length !== values.length) fail("Duplicate or inactive " + n);
    if (
      k === "subcategory" &&
      rows.some((x: Row) => !r.category_ids.includes(x.category_id))
    )
      fail("Subcategory outside selected categories");
  }
  const all = [
    ...new Set([...r.media_ids, r.thumbnail_media_id].filter(Boolean)),
  ];
  const files: Row[] = all.length
    ? await q("SELECT id,file_type FROM tbl_media_library WHERE id IN (?)", all)
    : [];
  if (
    files.length !== all.length ||
    (r.thumbnail_media_id &&
      !files.some(
        (f) => f.id === r.thumbnail_media_id && f.file_type === "image",
      ))
  )
    fail("Invalid media selection");
  const link = r.content_format === "external_link";
  if (info.reuse_permission !== "permitted" && !link)
    fail("Only attributed links allowed for this source");
  if (
    link &&
    (r.content ||
      r.excerpt ||
      all.length ||
      !r.source_url ||
      !info.attribution_text?.trim() ||
      Object.keys(r.metadata).length)
  )
    fail(
      "Links require attribution and source URL only, without body, summary, media or metadata",
    );
  if (!ready || link) return;
  const m = r.metadata;
  if (info.slug === "video" || r.content_format === "video") {
    if (
      !m.provider ||
      !m.video_url ||
      !m.duration ||
      !r.thumbnail_media_id ||
      !r.excerpt
    )
      fail("Complete video details, thumbnail and description");
  } else if (!r.plain_text && r.content_format !== "document")
    fail("Body required for publication");
  if (
    info.slug === "news" &&
    (!r.source_url || !r.excerpt || !m.publication_date)
  )
    fail("News requires a summary, original URL and publication date");
  if (info.slug === "tutorial" && (!m.difficulty || !m.duration))
    fail("Tutorial needs difficulty and duration");
  if (
    info.slug === "research-report" &&
    (!m.organization || !m.publication_date || !m.period || !r.source_url)
  )
    fail("Complete organization, date, period and report URL");
  if (
    (info.slug === "research-report" || r.content_format === "document") &&
    !files.some((f) => f.file_type === "pdf")
  )
    fail("Attach a PDF");
}
export async function write(q: Query, input: Row, uid: number, key = 0) {
  const r: Row = fields.parse(input);
  if (r.slug === "featured") fail("Reserved slug");
  const raw = r.content;
  const html =
    r.content_format === "markdown"
      ? await (await import("marked")).marked.parse(raw)
      : r.content_format === "text"
        ? escape(raw).replace(/\n/g, "<br>")
        : raw;
  const inline = new Set<number>();
  r.content = sanitize(html, {
    allowedTags:
      "p br h1 h2 h3 h4 strong b em i u s ul ol li blockquote table thead tbody tr th td a pre code img hr".split(
        " ",
      ),
    allowedAttributes: { a: ["href", "title"], img: ["src", "alt"] },
    allowedSchemes: ["http", "https"],
    allowProtocolRelative: false,
    exclusiveFilter: (f) => {
      if (f.tag !== "img") return false;
      const src = f.attribs.src || "";
      const value = Number(src.slice(imagePath.length).split("/")[0]);
      if (!Number.isSafeInteger(value) || src !== imagePath + value + "/file")
        return true;
      inline.add(value);
      return false;
    },
  });
  r.media_ids = [...new Set([...r.media_ids, ...inline])];
  r.plain_text = decode(
    sanitize(r.content.replace(/</g, " <"), {
      allowedTags: [],
      allowedAttributes: {},
    }),
  )
    .replace(/\s+/g, " ")
    .trim();
  r.word_count = r.plain_text ? r.plain_text.split(" ").length : 0;
  r.reading_time = Math.ceil(r.word_count / 200);
  r.normalized_title = normalize(r.title);
  r.content_hash = r.plain_text ? hash(normalize(r.plain_text)) : null;
  if (r.canonical_url) {
    const c = new URL(r.canonical_url);
    c.hash = "";
    for (const k of Array.from(c.searchParams.keys()))
      if (/^(utm_|fbclid|gclid)/i.test(k)) c.searchParams.delete(k);
    c.searchParams.sort();
    r.canonical_url = c.href.replace(/\/$/, "");
  }
  r.canonical_hash = r.canonical_url ? hash(r.canonical_url) : null;
  r.external_id = r.external_id || null;
  if (r.external_id && /\p{Cc}/u.test(r.external_id))
    fail("Invalid external ID");
  await validate(q, r);
  const [dup] = await q(
    "SELECT id FROM tbl_contents WHERE id<>? AND (slug=? OR content_hash=? OR canonical_hash=? OR (source_id=? AND external_id=?)) LIMIT 1",
    key,
    r.slug,
    r.content_hash,
    r.canonical_hash,
    r.source_id,
    r.external_id,
  );
  if (dup) fail("Duplicate slug, body, canonical URL or source reference", 409);
  if (
    !input.confirm_title &&
    (
      await q(
        "SELECT id FROM tbl_contents WHERE normalized_title=? AND id<>? AND deleted_at IS NULL LIMIT 1",
        r.normalized_title,
        key,
      )
    ).length
  )
    fail("Similar title. Confirm to save related content.", 409);
  const data: Row = {
    ...r,
    body_input: ["markdown", "text"].includes(r.content_format)
      ? raw
      : r.content,
    metadata: JSON.stringify(r.metadata),
    updated_by: uid,
  };
  for (const k of Object.keys(data))
    if (
      k.endsWith("_ids") ||
      k.endsWith("_weights") ||
      k === "primary_category_id"
    )
      delete data[k];
  if (key)
    await q(
      "UPDATE tbl_contents SET ?,updated_at=UTC_TIMESTAMP() WHERE id=?",
      data,
      key,
    );
  else {
    key = (
      await q("INSERT INTO tbl_contents SET ?", { ...data, created_by: uid })
    ).insertId;
    await q(
      "INSERT INTO tbl_content_status_history(content_id,new_status,changed_by) VALUES(?,'draft',?)",
      key,
      uid,
    );
  }
  for (const [k, n] of Object.entries(maps)) {
    await q("DELETE FROM " + mappingTable(n) + " WHERE content_id=?", key);
    for (const [i, value] of r[k + "_ids"].entries()) {
      const row: Row = { content_id: key, [k + "_id"]: value };
      if (k === "category")
        row.is_primary = Number(value === r.primary_category_id);
      if (["interest", "profession"].includes(k))
        row.relevance_weight = r[k + "_weights"][value] ?? 1;
      if (k === "media")
        Object.assign(row, {
          sort_order: i,
          media_role: inline.has(value) ? "inline" : "attachment",
        });
      await q("INSERT INTO " + mappingTable(n) + " SET ?", row);
    }
  }
  await snapshot(q, key, uid);
  return key;
}

const transitions: Record<string, [string, string, string[]]> = {
  "submit-review": ["pending_review", "edit", ["draft", "rejected"]],
  approve: ["approved", "approve", ["pending_review"]],
  reject: ["rejected", "review", ["pending_review"]],
  publish: ["published", "publish", ["approved", "draft", "pending_review"]],
  schedule: ["scheduled", "schedule", ["approved"]],
  "cancel-schedule": ["approved", "schedule", ["scheduled"]],
  archive: [
    "archived",
    "publish",
    ["published", "draft", "rejected", "approved"],
  ],
  restore: ["draft", "edit", ["archived"]],
};
export async function transition(
  q: Query,
  r: Row,
  action: string,
  b: Row,
  uid: number | null,
  guard: (p: string) => void,
  worker = false,
) {
  if (!Object.hasOwn(transitions, action)) fail("Unknown action", 404);
  const [next, permission, from] = transitions[action];
  if (!worker) {
    guard("contents." + permission);
    if (
      ["publish", "schedule"].includes(action) &&
      (r.thumbnail_media_id || r.media_ids.length)
    )
      guard("media.view");
  }
  if (worker ? r.status !== "scheduled" : !from.includes(r.status))
    fail("Invalid transition from " + r.status, 409);
  const remark = z
    .string()
    .trim()
    .max(2000)
    .parse(b.remark || "");
  if (action === "reject" && !remark) fail("Enter a rejection reason");
  if (["approve", "schedule", "publish"].includes(action))
    await validate(q, r, true);
  let date = null;
  if (action === "schedule") {
    const time = new Date(
      z.iso.datetime({ offset: true }).parse(b.scheduled_at),
    );
    if (time.getTime() <= Date.now()) fail("Choose a future time");
    date = time.toISOString().slice(0, 19).replace("T", " ");
  }
  await q(
    "UPDATE tbl_contents SET status=?,scheduled_at=?,published_at=IF(?='published',UTC_TIMESTAMP(),published_at),updated_by=?,updated_at=UTC_TIMESTAMP(),retry_at=NULL,last_failure=NULL,attempts=0 WHERE id=?",
    next,
    date,
    next,
    uid,
    r.id,
  );
  if (["approve", "reject"].includes(action))
    await q(
      "UPDATE tbl_contents SET reviewed_by=?,reviewed_at=UTC_TIMESTAMP() WHERE id=?",
      uid,
      r.id,
    );
  if (["restore", "submit-review"].includes(action))
    await q(
      "UPDATE tbl_contents SET reviewed_by=NULL,reviewed_at=NULL WHERE id=?",
      r.id,
    );
  await q(
    "INSERT INTO tbl_content_status_history(content_id,previous_status,new_status,remark,changed_by) VALUES(?,?,?,?,?)",
    r.id,
    r.status,
    next,
    worker ? "Automatic publication" : remark,
    uid,
  );
}
export async function publishDue() {
  const db = await pool.getConnection();
  const q: Query = async (sql, ...args) => (await db.query(sql, args))[0];
  const due =
    "status='scheduled' AND scheduled_at<=UTC_TIMESTAMP() AND deleted_at IS NULL AND (retry_at IS NULL OR retry_at<=UTC_TIMESTAMP())";
  try {
    for (const row of await q(
      "SELECT id FROM tbl_contents WHERE " +
        due +
        " ORDER BY scheduled_at LIMIT 25",
    )) {
      try {
        await db.beginTransaction();
        if (
          !(
            await q(
              "SELECT id FROM tbl_contents WHERE id=? AND " +
                due +
                " FOR UPDATE",
              row.id,
            )
          ).length
        ) {
          await db.rollback();
          continue;
        }
        await transition(
          q,
          await detail(q, row.id),
          "publish",
          {},
          null,
          () => {},
          true,
        );
        await q(
          "INSERT INTO tbl_audit_logs(action,module,entity_id,description) VALUES('publish','contents',?,'Scheduled publication')",
          row.id,
        );
        await db.commit();
      } catch (e: any) {
        await db.rollback();
        await q(
          "UPDATE tbl_contents SET attempts=attempts+1,last_failure=?,retry_at=DATE_ADD(UTC_TIMESTAMP(),INTERVAL LEAST(3600,30*attempts) SECOND) WHERE id=? AND " +
            due,
          e.status === 422 ? e.message : "Publication failed, retry pending",
          row.id,
        );
      }
    }
  } finally {
    db.release();
  }
}
