import { Router, Request } from "express";
import { z } from "zod";
import sharp from "sharp";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile, unlink } from "node:fs/promises";
import path from "node:path";
import { pool } from "../services/health";

const folder = path.resolve(process.cwd(), "../uploads/taxonomy");
const flag = z.union([z.literal(0), z.literal(1)]);
const id = z.number().int().positive().max(2147483647);
const text = z.string().trim().min(1).max(120);
const common = { name: text, status: flag };
const core = {
  ...common,
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
    .max(150),
  description: z.string().max(4000).optional(),
};
const sorted = {
  ...core,
  icon: z
    .string()
    .regex(/^[a-zA-Z0-9-]{0,48}$/)
    .optional(),
  sort_order: z.number().int().min(0).max(1000000),
};
const image = z.string().max(2800000).nullable().optional();
const schemas: Record<string, z.ZodObject<any>> = {
  categories: z.strictObject({
    ...sorted,
    image,
    color: z
      .string()
      .regex(/^#[0-9a-f]{6}$/i)
      .optional(),
    is_featured: flag,
  }),
  subcategories: z.strictObject({ ...sorted, image, category_id: id }),
  professions: z.strictObject(sorted),
  interests: z.strictObject(sorted),
  "content-types": z.strictObject(sorted),
  tags: z.strictObject(core),
  languages: z.strictObject({
    ...common,
    native_name: text,
    language_code: z
      .string()
      .trim()
      .toLowerCase()
      .max(35)
      .regex(/^[a-z]{2,8}(-[a-z0-9]{1,8})*$/),
    direction: z.enum(["ltr", "rtl"]),
  }),
};
export const isMaster = (key: string) => Object.hasOwn(schemas, key);
type Query = (sql: string, ...args: unknown[]) => Promise<any>;
type Context = {
  q: Query;
  uid: number;
  guard: (key: string) => void;
  audit: (
    uid: number,
    action: string,
    area: string,
    id: number | null,
  ) => Promise<any>;
  save: (data: unknown, status?: number) => Promise<void>;
};
function reject(status: number, message: string): never {
  throw Object.assign(Error(message), { status });
}
const activeParent =
  "EXISTS (SELECT 1 FROM tbl_categories c WHERE c.id=m.category_id AND c.status=1)";
async function list(
  q: Query,
  area: string,
  req: Request,
  publicOnly = false,
  parent?: number,
) {
  const page = z.coerce
    .number()
    .int()
    .positive()
    .max(1000000)
    .parse(req.query.page ?? 1);
  const size = z.coerce
    .number()
    .int()
    .min(1)
    .max(500)
    .parse(req.query.size ?? 10);
  const word =
    "%" +
    z
      .string()
      .max(120)
      .parse(req.query.q ?? "") +
    "%";
  const lang = area === "languages",
    sub = area === "subcategories";
  const args: unknown[] = [word, word];
  let where =
    " FROM tbl_" +
    area.replace("-", "_") +
    " m WHERE (m.name LIKE ? OR m." +
    (lang ? "language_code" : "slug") +
    " LIKE ?)";
  if (publicOnly)
    where += " AND m.status=1" + (sub ? " AND " + activeParent : "");
  else if (req.query.status) {
    where += " AND m.status=?";
    args.push(z.enum(["0", "1"]).parse(req.query.status));
  }
  if (sub && (parent || req.query.category_id)) {
    where += " AND m.category_id=?";
    args.push(parent ?? id.parse(Number(req.query.category_id)));
  }
  let cols = publicOnly
    ? Object.keys(schemas[area].shape)
        .filter((k) => k !== "status")
        .map((k) => "m." + k)
        .join(",") + ",m.id"
    : "m.*";
  if (publicOnly && sub && req.query.options)
    cols +=
      ", (SELECT name FROM tbl_categories c WHERE c.id=m.category_id) parent";
  if (!publicOnly) {
    if (area === "categories")
      cols +=
        ", (SELECT COUNT(*) FROM tbl_subcategories s WHERE s.category_id=m.id) children,(SELECT COUNT(*) FROM tbl_interest_categories i WHERE i.category_id=m.id) usage_count";
    if (area === "professions")
      cols +=
        ", (SELECT COUNT(*) FROM tbl_profession_interests p WHERE p.profession_id=m.id) usage_count";
    if (sub)
      cols +=
        ", (SELECT name FROM tbl_categories c WHERE c.id=m.category_id) parent";
  }
  const [{ total }] = await q("SELECT COUNT(*) total" + where, ...args);
  const order = lang || area === "tags" ? "" : "m.sort_order,";
  return {
    page,
    size,
    total,
    items: await q(
      "SELECT " +
        cols +
        where +
        " ORDER BY " +
        order +
        "m.name,m.id LIMIT ? OFFSET ?",
      ...args,
      size,
      (page - 1) * size,
    ),
  };
}
export const publicTaxonomy = Router();
publicTaxonomy.get("/images/:file", (req, res) => {
  if (!/^[a-f0-9-]{36}\.webp$/.test(req.params.file)) {
    res.sendStatus(404);
    return;
  }
  res
    .set("Cross-Origin-Resource-Policy", "cross-origin")
    .sendFile(req.params.file, { root: folder }, (err) => {
      if (err && !res.headersSent) res.sendStatus(404);
    });
});
publicTaxonomy.get(
  ["/categories/:id/subcategories", "/:resource"],
  async (req, res, next) => {
    const parent = req.params.id;
    const area = parent ? "subcategories" : String(req.params.resource);
    if (
      !isMaster(area) ||
      area === "tags" ||
      (area === "subcategories" && !parent)
    )
      return next();
    try {
      const data = await list(
        async (s, ...params: any[]) => (await pool.query(s, params))[0],
        area,
        req,
        true,
        parent ? id.parse(Number(parent)) : undefined,
      );
      res.json({ success: true, data });
    } catch (e) {
      next(e instanceof z.ZodError ? { status: 400 } : e);
    }
  },
);
async function upload(value: string) {
  const match =
    /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match) reject(422, "Choose a JPEG, PNG or WebP image");
  const bytes = Buffer.from(match[2], "base64");
  if (bytes.length > 2097152) reject(422, "Maximum image size is 2 MiB");
  const input = sharp(bytes, { limitInputPixels: 16000000, failOn: "warning" });
  const info = await input.metadata().catch(() => null);
  if (!info || info.format !== match[1] || (info.pages ?? 1) > 1)
    reject(422, "Invalid image content");
  const buffer = await input
    .resize(1280, 1280, { fit: "inside", withoutEnlargement: true })
    .webp()
    .toBuffer()
    .catch(() => reject(422, "Image decoding failed"));
  await mkdir(folder, { recursive: true });
  const file = randomUUID() + ".webp";
  await writeFile(path.join(folder, file), buffer, { flag: "wx" });
  return file;
}
async function mapping(
  req: Request,
  ctx: Context,
  area: string,
  target: number,
  sub: string,
) {
  const { q, guard, save, audit, uid } = ctx;
  const prof = area === "professions";
  if (!(
    (prof && sub === "interests") ||
    (area === "interests" && ["categories", "subcategories"].includes(sub))
  ))
    reject(404, "Unknown mapping");
  const module = prof ? "profession-interests" : "interest-categories";
  const left = prof ? "profession" : "interest",
    right = prof
      ? "interest"
      : sub === "categories"
        ? "category"
        : "subcategory";
  const table = "tbl_" + left + "_" + sub;
  guard(module + ".view");
  const [source] = await q(
    "SELECT status FROM tbl_" + area + " WHERE id=?",
    target,
  );
  if (!source) reject(404, "Unknown source");
  const sql = " FROM " + table + " WHERE " + left + "_id=?";
  const existing = await q(
    "SELECT " +
      right +
      "_id id,relevance_weight+0e0 relevance_weight,status" +
      sql,
    target,
  );
  if (req.method === "GET") return save(existing);
  if (req.method !== "PUT") reject(405, "Use PUT");
  guard(module + ".manage");
  if (!source.status) reject(409, "Source is inactive");
  const rows = z
    .array(
      z.strictObject({
        id,
        relevance_weight: z.number().min(0).max(1),
        status: flag,
      }),
    )
    .max(5000)
    .parse(req.body.mappings);
  if (new Set(rows.map((x) => x.id)).size !== rows.length)
    reject(409, "Duplicate mapping");
  const candidates = new Set(
    (
      await q(
        "SELECT m.id FROM tbl_" +
          sub +
          " m WHERE m.status=1" +
          (right === "subcategory" ? " AND " + activeParent : ""),
      )
    ).map((r: any) => r.id),
  );
  for (const row of rows)
    if (!candidates.has(row.id)) reject(409, "Inactive or missing target");
  for (const row of existing)
    if (candidates.has(row.id) && !rows.some((x) => x.id === row.id))
      await q(
        "DELETE FROM " +
          table +
          " WHERE " +
          left +
          "_id=? AND " +
          right +
          "_id=?",
        target,
        row.id,
      );
  for (const row of rows)
    await q(
      "INSERT INTO " +
        table +
        " (" +
        left +
        "_id," +
        right +
        "_id,relevance_weight,status) VALUES(?,?,?,?) ON DUPLICATE KEY UPDATE relevance_weight=VALUES(relevance_weight),status=VALUES(status)",
      target,
      row.id,
      row.relevance_weight,
      row.status,
    );
  await audit(uid, "map " + sub, module, target);
  return save({ id: target });
}
export async function taxonomy(req: Request, ctx: Context) {
  const { q, guard, save, audit, uid } = ctx;
  const [area, key, sub] = req.path.slice(1).split("/");
  const table = "tbl_" + area.replace("-", "_"),
    method = req.method;
  const b = req.body ?? {};

  if (method === "GET" && !key && req.query.options) {
    const scope = z
      .enum(["subcategories", "profession-interests", "interest-categories"])
      .parse(req.query.options);
    guard(scope + ".view");
    if (
      !(scope === "subcategories"
        ? area === "categories"
        : scope === "profession-interests"
          ? ["professions", "interests"].includes(area)
          : ["interests", "categories", "subcategories"].includes(area))
    )
      reject(403, "Invalid options");
    return save(await list(q, area, req, scope !== "subcategories"));
  }
  if (area === "categories" && key === "bulk-status" && method === "PATCH") {
    guard("categories.edit");
    const ids = z.array(id).min(1).max(500).parse(b.ids);
    await q(
      "UPDATE tbl_categories SET status=?,updated_by=? WHERE id IN (?)",
      flag.parse(b.status),
      uid,
      ids,
    );
    for (const entity of new Set(ids))
      await audit(uid, "bulk status", area, entity);
    return save({ count: ids.length });
  }
  let target = key ? id.parse(Number(key)) : 0;
  if (sub && sub !== "status") return mapping(req, ctx, area, target, sub);
  const action =
    method === "GET" && !sub
      ? "view"
      : method === "POST" && !target
        ? "create"
        : method === "PATCH" && target
          ? "edit"
          : method === "DELETE" && target && !sub
            ? "delete"
            : reject(405, "Invalid operation");
  guard(area + "." + action);
  const [old] = target
    ? await q("SELECT * FROM " + table + " WHERE id=?", target)
    : [];
  if (target && !old) reject(404, "Record not found");
  if (action === "view") return save(old || (await list(q, area, req)));
  let file: string | undefined;
  try {
    if (action === "delete")
      await q("DELETE FROM " + table + " WHERE id=?", target);
    else {
      const schema = schemas[area];
      const data: Record<string, any> = sub
        ? { status: flag.parse(b.status) }
        : target
          ? schema.partial().parse(b)
          : schema.parse({
              status: 1,
              ...("sort_order" in schema.shape ? { sort_order: 0 } : {}),
              ...(area === "categories" ? { is_featured: 0 } : {}),
              ...b,
            });
      if (!Object.keys(data).length) reject(400, "Empty update");
      if (area === "categories" || area === "subcategories") {
        if (typeof data.image === "string") {
          file = await upload(data.image);
          data.image = file;
        }
        data.updated_by = uid;
        if (!target) data.created_by = uid;
      }
      if (target)
        await q("UPDATE " + table + " SET ? WHERE id=?", data, target);
      else target = (await q("INSERT INTO " + table + " SET ?", data)).insertId;
    }
    await audit(uid, action, area, target);
    await save({ id: target }, action === "create" ? 201 : 200);
  } catch (e: any) {
    if (file) await unlink(path.join(folder, file)).catch(() => {});
    if (e.code === "ER_ROW_IS_REFERENCED_2")
      reject(409, "Record in use. Deactivate it instead.");
    throw e;
  }
}
