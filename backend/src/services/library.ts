import { Request, Response } from "express";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile, unlink } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { PDFDocument, PDFDict, PDFName } from "pdf-lib";
import { z } from "zod";
import {
  id,
  flag,
  slug,
  url,
  fail,
  visible,
  joins,
  Query,
  Row,
} from "./editorial";
const folder = path.resolve(process.env.CMS_UPLOAD_DIR || "../uploads/cms");
const source = z.strictObject({
  name: z.string().trim().min(1).max(150),
  slug: slug.max(160),
  source_type: z.enum([
    "manual",
    "github",
    "hugging_face",
    "kaggle",
    "rss",
    "api",
    "website",
    "official_publication",
  ]),
  website_url: url.optional(),
  feed_url: url.optional(),
  description: z.string().max(4000).optional(),
  license_name: z.string().max(200).optional(),
  license_url: url.optional(),
  reuse_permission: z.enum(["unknown", "permitted", "restricted", "link_only"]),
  attribution_text: z.string().max(2000).optional(),
  status: flag.default(1),
});
const media = z.object({
  title: z.string().max(200).optional(),
  description: z.string().max(1000).optional(),
  alt_text: z.string().max(250).optional(),
  source_url: url.optional(),
});
async function store(input: Row, uid: number) {
  const original_filename = z
    .string()
    .trim()
    .min(1)
    .max(200)
    .regex(/^[^\\/:\p{Cc}]+\.(png|webp|jpe?g|pdf)$/iu)
    .parse(input.name);
  const match =
    /^data:(image\/(?:jpeg|png|webp)|application\/pdf);base64,([A-Za-z0-9+/]+={0,2})$/.exec(
      String(input.data),
    );
  if (!match) fail("Choose a JPEG, PNG, WebP or PDF");
  const buffer = Buffer.from(match[2], "base64");
  if (!buffer.length || buffer.length > 5242880)
    fail("Limit each file to 5 MiB");
  const pdf = match[1] === "application/pdf";
  if (
    original_filename.split(".").pop()?.toLowerCase().replace("jpg", "jpeg") !==
    match[1].split("/")[1]
  )
    fail("File type mismatch");
  let output: Buffer = buffer,
    width = null,
    height = null;
  if (pdf) {
    if (
      buffer.subarray(0, 5).toString() !== "%PDF-" ||
      !buffer.subarray(-1024).toString().trimEnd().endsWith("%%EOF")
    )
      fail("Invalid PDF");
    try {
      const doc = await PDFDocument.load(buffer, {
        throwOnInvalidObject: true,
        updateMetadata: false,
      });
      if (!doc.getPageCount() || doc.getPageCount() > 500) throw Error();
      for (const [, obj] of doc.context.enumerateIndirectObjects()) {
        const dict = obj instanceof PDFDict ? obj : (obj as any).dict;
        if (
          dict &&
          [
            "OpenAction",
            "AA",
            "JS",
            "JavaScript",
            "EmbeddedFiles",
            "AcroForm",
            "RichMedia",
            "Launch",
            "XFA",
          ].some((k) => dict.has(PDFName.of(k)))
        )
          throw Error();
      }
      output = Buffer.from(await doc.save({ useObjectStreams: false }));
    } catch {
      fail("Use a valid static, unencrypted PDF");
    }
  } else {
    const img = sharp(buffer, {
      limitInputPixels: 20000000,
      failOn: "warning",
    });
    const info = await img.metadata().catch(() => null);
    if (!info || "image/" + info.format !== match[1] || (info.pages || 1) > 1)
      fail("Invalid image");
    const result = await img
      .rotate()
      .resize(2400, 2400, { fit: "inside", withoutEnlargement: true })
      .webp()
      .toBuffer({ resolveWithObject: true })
      .catch(() => fail("Image decoding failed"));
    output = result.data;
    width = result.info.width;
    height = result.info.height;
  }
  const filename = randomUUID() + (pdf ? ".pdf" : ".webp");
  await mkdir(folder, { recursive: true });
  await writeFile(path.join(folder, filename), output, { flag: "wx" });
  return {
    ...media.parse(input),
    original_filename,
    filename,
    file_type: pdf ? "pdf" : "image",
    mime_type: pdf ? "application/pdf" : "image/webp",
    file_size: output.length,
    width,
    height,
    uploaded_by: uid,
  };
}
export async function serve(
  q: Query,
  res: Response,
  key: number,
  publicOnly: boolean,
) {
  const [file] = await q(
    "SELECT filename,mime_type FROM tbl_media_library m WHERE m.id=?" +
      (publicOnly
        ? " AND EXISTS (SELECT 1 " +
          joins +
          " WHERE " +
          visible +
          " AND (c.thumbnail_media_id=m.id OR EXISTS(SELECT 1 FROM tbl_content_media cm WHERE cm.content_id=c.id AND cm.media_id=m.id)))"
        : ""),
    key,
  );
  if (!file || !/^[a-f0-9-]{36}\.(pdf|webp)$/.test(file.filename)) {
    res.sendStatus(404);
    return;
  }
  res.set({
    "Cache-Control": "private, no-store",
    "Cross-Origin-Resource-Policy": "cross-origin",
    "Content-Security-Policy":
      "default-src 'none'; sandbox; frame-ancestors 'none'",
    "Content-Disposition":
      file.mime_type === "application/pdf" ? "attachment" : "inline",
  });
  res.sendFile(file.filename, { root: folder }, (err) => {
    if (err && !res.headersSent) res.sendStatus(404);
  });
}
export function paging(req: Request) {
  const page = z.coerce
    .number()
    .int()
    .min(1)
    .max(1000000)
    .parse(req.query.page || 1);
  const size = z.coerce
    .number()
    .int()
    .min(1)
    .max(500)
    .parse(req.query.size || 10);
  return {
    page,
    size,
    offset: (page - 1) * size,
    word:
      "%" +
      z
        .string()
        .max(200)
        .parse(req.query.q || "") +
      "%",
  };
}
export type Context = {
  q: Query;
  uid: number;
  guard: (p: string) => void;
  can: (p: string) => boolean;
  audit: (
    uid: number,
    action: string,
    area: string,
    id: number | null,
  ) => Promise<any>;
  save: (data: unknown, status?: number) => Promise<void>;
  commit: () => Promise<void>;
};
export async function library(req: Request, res: Response, ctx: Context) {
  const { q, guard, save, uid, audit } = ctx;
  const [area, k, sub] = req.path.slice(1).split("/");
  const image = area === "media",
    table = image ? "tbl_media_library" : "tbl_content_sources";
  const key = k && k !== "upload" ? id.parse(Number(k)) : 0;
  const method = req.method,
    b = req.body || {};
  if (image && sub === "file" && method === "GET") {
    guard("media.view");
    await ctx.commit();
    return serve(q, res, key, false);
  }
  if (sub || (k === "upload" && (!image || method !== "POST")))
    fail("Unknown path", 404);
  guard(area + ".view");
  if (method === "GET" && !key) {
    const { word, page, size, offset } = paging(req);
    const params: unknown[] = [word];
    let where =
      " FROM " +
      table +
      " m WHERE " +
      (image ? "CONCAT(original_filename,' ',COALESCE(title,''))" : "name") +
      " LIKE ?";
    if (image && req.query.file_type) {
      where += " AND file_type=?";
      params.push(z.enum(["pdf", "image"]).parse(req.query.file_type));
    }
    const [{ total }] = await q("SELECT COUNT(*) total" + where, ...params);
    return save({
      total,
      page,
      size,
      items: await q(
        "SELECT m.*" +
          (image
            ? ""
            : ", (SELECT COUNT(*) FROM tbl_contents WHERE source_id=m.id AND deleted_at IS NULL) content_count") +
          where +
          " ORDER BY m.id DESC LIMIT ? OFFSET ?",
        ...params,
        size,
        offset,
      ),
    });
  }
  const [old] = key
    ? await q("SELECT * FROM " + table + " WHERE id=?", key)
    : [];
  if (key && !old) fail("Not found", 404);
  if (method === "GET" && key) return save(old);
  guard(area + ".manage");
  let entity = key;
  if (method === "POST" && !key) {
    if (image) {
      const files = z
        .array(z.record(z.string(), z.unknown()))
        .min(1)
        .max(10)
        .parse(b.files || [b]);
      const created: Row[] = [];
      try {
        for (const input of files) {
          media.parse(input);
          const file = await store(input, uid);
          created.push(file);
          const result = await q("INSERT INTO tbl_media_library SET ?", file);
          Object.assign(file, { id: result.insertId });
          await audit(uid, "upload", area, result.insertId);
        }
        return await save({ id: created[0].id, items: created }, 201);
      } catch (e) {
        await Promise.allSettled(
          created.map((f) => unlink(path.join(folder, f.filename))),
        );
        throw e;
      }
    }
    entity = (
      await q("INSERT INTO tbl_content_sources SET ?", {
        ...source.parse(b),
        created_by: uid,
      })
    ).insertId;
  } else if (method === "PATCH" && key) {
    const data = image ? media.parse(b) : source.partial().parse(b);
    if (!Object.keys(data).length) fail("No fields");
    await q(
      "UPDATE " + table + " SET ?,updated_at=UTC_TIMESTAMP() WHERE id=?",
      data,
      key,
    );
  } else if (method === "DELETE" && key) {
    if (
      image &&
      (
        await q(
          "SELECT id FROM tbl_content_revisions WHERE JSON_CONTAINS(snapshot_json,?,'$.media_ids') OR JSON_EXTRACT(snapshot_json,'$.thumbnail_media_id')=? LIMIT 1",
          String(key),
          key,
        )
      ).length
    )
      fail("Referenced in revision history", 409);
    try {
      await q("DELETE FROM " + table + " WHERE id=?", key);
    } catch {
      fail("Record is referenced", 409);
    }
  } else fail("Invalid request", 405);
  await audit(uid, method, area, entity);
  await save({ id: entity }, method === "POST" ? 201 : 200);
  if (
    image &&
    method === "DELETE" &&
    /^[a-f0-9-]{36}\.(pdf|webp)$/.test(old.filename)
  )
    await unlink(path.join(folder, old.filename)).catch(() =>
      console.warn("Media cleanup needed", key),
    );
}
