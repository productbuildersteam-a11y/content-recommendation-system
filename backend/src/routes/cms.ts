import { Router, Request, Response } from "express";
import { z } from "zod";
import {
  id,
  flag,
  fail,
  visible,
  joins,
  dates,
  detail,
  snapshot,
  write,
  transition,
  Query,
  Row,
  maps,
  mappingTable,
  imagePath,
  fileBase,
} from "../services/editorial";
import { serve, paging, library, Context } from "../services/library";
import { pool } from "../services/health";
export const publicCMS = Router();
const query: Query = async (s, ...args) => (await pool.query(s, args))[0];
async function list(req: Request, q: Query, pub = false, slug?: string) {
  const { word, page, size, offset } = paging(req);
  const args: any[] = [word];
  let where =
    joins +
    " WHERE " +
    (pub ? visible : "c.deleted_at IS NULL") +
    " AND c.title LIKE ?";
  function filter(s: string, val: any) {
    where += " AND " + s;
    args.push(val);
  }
  if (slug) filter("c.slug=?", slug);
  if (pub && req.path === "/contents/featured") where += " AND c.is_featured=1";
  if (!pub) {
    for (const k of ["source_id", "content_type_id", "language_id"])
      if (req.query[k]) filter("c." + k + "=?", id.parse(Number(req.query[k])));
    if (req.query.imported === "1")
      where +=
        " AND EXISTS(SELECT 1 FROM tbl_imported_content_records ic WHERE ic.content_id=c.id)";
    if (req.query.status)
      filter("c.status=?", z.string().parse(req.query.status));
    if (req.query.type) filter("t.slug=?", z.string().parse(req.query.type));
    if (req.query.featured)
      filter("c.is_featured=?", flag.parse(Number(req.query.featured)));
    if (req.query.from)
      filter("c.created_at>=?", z.iso.date().parse(req.query.from));
    if (req.query.to)
      filter(
        "c.created_at<DATE_ADD(?,INTERVAL 1 DAY)",
        z.iso.date().parse(req.query.to),
      );
    for (const [k, n] of Object.entries(maps))
      if (req.query[k + "_id"])
        filter(
          "EXISTS(SELECT 1 FROM " +
            mappingTable(n) +
            " x WHERE x.content_id=c.id AND x." +
            k +
            "_id=?)",
          id.parse(Number(req.query[k + "_id"])),
        );
  }
  const cols =
    "c.id,c.title,c.slug,c.excerpt,c.author_name,c.thumbnail_media_id,c.content_format,c.is_featured,c.is_editor_pick,c.source_url,c.canonical_url,s.name source,s.attribution_text,t.name type_name,l.language_code,DATE_FORMAT(c.published_at,'%Y-%m-%dT%H:%i:%sZ') published_at,(SELECT name FROM tbl_categories g JOIN " +
    mappingTable("categories") +
    " j ON j.category_id=g.id WHERE j.content_id=c.id AND j.is_primary=1 LIMIT 1) primary_category";
  const select =
    cols +
    (pub
      ? slug
        ? ",c.content,c.metadata,c.word_count,c.reading_time,c.meta_title,c.meta_description"
        : ""
      : ",c.status,c.visibility,c.last_failure,a.name creator," + dates);
  const [{ total }] = await q("SELECT COUNT(*) total" + where, ...args);
  const sort = pub
    ? "c.published_at DESC"
    : req.query.sort === "title"
      ? "c.title"
      : req.query.sort === "oldest"
        ? "c.created_at ASC"
        : req.query.sort === "published"
          ? "c.published_at DESC"
          : "c.created_at DESC";
  const items = await q(
    "SELECT " +
      select +
      where +
      " ORDER BY " +
      sort +
      ",c.id DESC LIMIT ? OFFSET ?",
    ...args,
    size,
    offset,
  );
  if (pub)
    for (const row of items) {
      if (row.thumbnail_media_id)
        row.thumbnail_url =
          fileBase + "/api/v1/public/media/" + row.thumbnail_media_id + "/file";
      if (slug) {
        row.content = row.content.replaceAll(
          imagePath,
          fileBase + "/api/v1/public/media/",
        );
        row.metadata =
          typeof row.metadata === "string"
            ? JSON.parse(row.metadata)
            : row.metadata;
        row.media = await q(
          "SELECT m.id,m.file_type,m.alt_text,cm.media_role FROM tbl_content_media cm JOIN tbl_media_library m ON m.id=cm.media_id WHERE cm.content_id=? ORDER BY cm.sort_order",
          row.id,
        );
      }
    }
  return slug ? items[0] : { page, size, total, items };
}
publicCMS.get("/media/:id/file", async (req, res) =>
  serve(query, res, id.parse(Number(req.params.id)), true),
);
publicCMS.get(
  ["/contents", "/contents/featured", "/contents/:slug"],
  async (req, res, next) => {
    try {
      res.set("Cache-Control", "no-store");
      const result = await list(
        req,
        query,
        true,
        req.path === "/contents/featured"
          ? undefined
          : (req.params.slug as string | undefined),
      );
      if (!result) {
        res.status(404).json({ success: false, error: "Not found" });
        return;
      }
      res.json({ success: true, data: result });
    } catch (e) {
      next(e instanceof z.ZodError ? { status: 400 } : e);
    }
  },
);
export async function cms(req: Request, res: Response, ctx: Context) {
  const { q, guard, save, audit, uid } = ctx;
  const [area, k, action, rev, restore] = req.path.slice(1).split("/");
  if (area !== "contents") return library(req, res, ctx);
  guard("contents.view");
  const b = req.body || {},
    method = req.method;
  if (method === "GET" && !k) return save(await list(req, q));
  if (method === "GET" && k === "options") {
    const options: Row = {};
    for (const n of [
      "content_types",
      "languages",
      "categories",
      "subcategories",
      "interests",
      "professions",
      "tags",
      "content_sources",
    ]) {
      options[n] = await q(
        "SELECT id,name," +
          (n === "languages"
            ? "language_code"
            : n === "subcategories"
              ? "category_id"
              : n === "content_sources"
                ? "slug,source_type,reuse_permission,attribution_text"
                : "slug") +
          " FROM tbl_" +
          n +
          " WHERE status=1 ORDER BY name",
      );
    }
    return save(options);
  }
  if (method === "POST" && k === "bulk-action") {
    const keys = z.array(id).min(1).max(50).parse(b.ids);
    for (const key of keys) {
      const r = await detail(q, key, true);
      await transition(
        q,
        r,
        z
          .enum(["submit-review", "archive", "publish", "restore", "approve"])
          .parse(b.action),
        b,
        uid,
        guard,
      );
      await audit(uid, b.action, area, key);
    }
    return save({ count: keys.length });
  }
  if (!k && method === "POST") {
    guard("contents.create");
    if (
      b.thumbnail_media_id ||
      b.media_ids?.length ||
      String(b.content).includes("<img")
    )
      guard("media.view");
    const key = await write(q, b, uid);
    await audit(uid, "create", area, key);
    return save({ id: key }, 201);
  }
  const key = id.parse(Number(k));
  const r = await detail(q, key, method !== "GET");
  if (
    method !== "GET" &&
    (b.thumbnail_media_id ||
      b.media_ids?.length ||
      String(b.content).includes("<img") ||
      action === "revisions" ||
      (["publish", "schedule"].includes(action) &&
        (r.thumbnail_media_id || r.media_ids.length)))
  )
    guard("media.view");
  if (method === "GET") {
    if (!action) {
      if ((await q("SHOW TABLES LIKE 'tbl_imported_content_records'")).length)
        r.import_job_id = (
          await q(
            "SELECT import_job_id FROM tbl_imported_content_records WHERE content_id=? LIMIT 1",
            key,
          )
        )[0]?.import_job_id;
      return save(r);
    }
    if (action === "revisions" || action === "status-history") {
      const rows = await q(
        "SELECT *,DATE_FORMAT(created_at,'%Y-%m-%dT%H:%i:%sZ') created_at FROM tbl_content_" +
          (action === "revisions" ? "revisions" : "status_history") +
          " WHERE content_id=? ORDER BY id DESC",
        key,
      );
      for (const item of rows)
        if (typeof item.snapshot_json === "string")
          item.snapshot_json = JSON.parse(item.snapshot_json);
      return save(rows);
    }
    fail("Unknown endpoint", 404);
  }
  if (method === "PATCH" && action === "featured") {
    guard("contents.publish");
    await q(
      "UPDATE tbl_contents SET is_featured=?,updated_by=?,updated_at=UTC_TIMESTAMP() WHERE id=?",
      flag.parse(b.is_featured),
      uid,
      key,
    );
    await snapshot(q, key, uid);
  } else if (method === "DELETE" && !action) {
    guard("contents.delete");
    if (!["draft", "rejected", "archived"].includes(r.status))
      fail("Archive or cancel the workflow before deleting", 409);
    await q(
      "UPDATE tbl_contents SET deleted_at=UTC_TIMESTAMP(),updated_by=? WHERE id=?",
      uid,
      key,
    );
  } else if (
    method === "POST" &&
    action === "revisions" &&
    restore === "restore"
  ) {
    guard("contents.edit");
    if (!["draft", "rejected"].includes(r.status))
      fail("Archive and restore to draft before applying a revision", 409);
    const [item] = await q(
      "SELECT snapshot_json FROM tbl_content_revisions WHERE content_id=? AND id=?",
      key,
      id.parse(Number(rev)),
    );
    if (!item) fail("Revision missing", 404);
    const prev =
      typeof item.snapshot_json === "string"
        ? JSON.parse(item.snapshot_json)
        : item.snapshot_json;
    if (r.status !== "draft") {
      await q(
        "UPDATE tbl_contents SET status='draft',reviewed_at=NULL,reviewed_by=NULL WHERE id=?",
        key,
      );
      await q(
        "INSERT INTO tbl_content_status_history(content_id,previous_status,new_status,changed_by,remark) VALUES(?,?,'draft',?,'Revision restored')",
        key,
        r.status,
        uid,
      );
    }
    await write(
      q,
      { ...prev, content: prev.body_input, confirm_title: true },
      uid,
      key,
    );
  } else if (method === "PATCH" && !action) {
    guard("contents.edit");
    if (!["draft", "rejected"].includes(r.status))
      fail("Only draft and rejected content is editable", 409);
    await write(q, { ...r, content: r.body_input, ...b }, uid, key);
  } else if (method === "POST" && action)
    await transition(q, r, action, b, uid, guard);
  else fail("Invalid action", 405);
  await audit(uid, action || method, area, key);
  return save({ id: key });
}
