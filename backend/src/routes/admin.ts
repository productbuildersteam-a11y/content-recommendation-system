import { Router } from "express";
import cookieParser from "cookie-parser";
import { rateLimit } from "express-rate-limit";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { randomUUID, randomBytes, createHash } from "node:crypto";
import { z } from "zod";
import { env } from "../config/env";
import { pool, database, ml } from "../services/health";
import { data, dataArea } from "./data";
import {manageReaders} from './readers'
import { cms } from "./cms";
import { isMaster, taxonomy } from "./taxonomy";
export const admin = Router();
const digest = (s: string) => createHash("sha256").update(s).digest("hex");
const opts = {
  httpOnly: true,
  secure: env.NODE_ENV === "production",
  sameSite: "strict" as const,
  path: "/",
};
const fail = (status = 403, message = "Access denied"): never => {
  throw Object.assign(Error(message), { status });
};
const expired = () => fail(401, "Please sign in again");
const password = z
  .string()
  .min(12)
  .refine((s) => Buffer.byteLength(s) <= 72);
const name = z.string().trim().min(1).max(100);
const email = z.email().max(190).toLowerCase();
const mobile = z.string().regex(/^[+() 0-9-]{0,25}$/);
const id = z.number().int().positive();
const ids = z.array(id).max(1000);
const fields = "id,name,email,mobile,status,last_login_at,created_at";
const dummy = bcrypt.hashSync(randomUUID(), 12);
admin.use(
  /^\/(data-|datasets|dataset-exports|classification-rules|import-)/,
  rateLimit({
    windowMs: 60000,
    limit: 150,
    standardHeaders: true,
    legacyHeaders: false,
  }),
);
admin.use(cookieParser(), (req, res, next) => {
  res.set("Cache-Control", "no-store");
  if (
    !["GET", "HEAD"].includes(req.method) &&
    (req.get("Origin") !== env.ADMIN_URL || req.get("X-Admin-Request") !== "1")
  ) {
    res.status(403).json({ success: false, error: "Request origin rejected" });
    return;
  }
  next();
});
admin.use(
  "/auth/login",
  rateLimit({
    windowMs: 60000,
    limit: 20,
    message: { success: false, error: "Please try again in a minute" },
  }),
);
admin.use(async (req, res) => {
  const db = await pool.getConnection();
  const q = async (sql: string, ...params: unknown[]): Promise<any> =>
    (await db.query(sql, params))[0];
  const one = async (sql: string, ...params: unknown[]) =>
    (await q(sql, ...params))[0];
  const audit = (
    uid: number | null,
    action: string,
    module = "auth",
    entity: number | null = null,
  ) =>
    q(
      "INSERT INTO tbl_audit_logs(admin_id,action,module,entity_id,description,ip_address,user_agent) VALUES(?,?,?,?,?,?,?)",
      uid,
      action,
      module,
      entity,
      action + " " + module,
      req.ip ?? "",
      (req.get("user-agent") || "").slice(0, 255),
    );
  const save = async (data: unknown = {}, status = 200) => {
    await db.commit();
    res
      .status(status)
      .json(
        status >= 400
          ? { success: false, error: data }
          : { success: true, data },
      );
  };
  const issue = async (
    uid: number,
    family: string = randomUUID(),
    until = new Date(Date.now() + 604800000),
  ) => {
    const token = randomBytes(48).toString("hex");
    await q(
      "INSERT INTO tbl_refresh_tokens(admin_id,token_hash,token_family,expires_at) VALUES(?,?,?,?)",
      uid,
      digest(token),
      family,
      until,
    );
    res.cookie("crs_r", token, { ...opts, expires: until });
    res.cookie(
      "crs_a",
      jwt.sign({ uid, family }, env.JWT_SECRET, { expiresIn: "10m" }),
      { ...opts, maxAge: 600000 },
    );
  };
  async function handle() {
    const { method, cookies } = req,
      b = req.body || {};
    const [area, key, sub, extra] = req.path.slice(1).split("/");
    if (
      extra !== undefined &&
      !/^\/contents\/\d+\/revisions\/\d+\/restore$/.test(req.path)
    )
      fail(404);
    const route = method + " " + req.path;
    await db.beginTransaction();
    if (method !== "GET")
      await q("SELECT id FROM tbl_roles WHERE slug='super-admin' FOR UPDATE");
    if (route === "POST /auth/login") {
      const user = await one(
        "SELECT * FROM tbl_admins WHERE email=?",
        email.safeParse(b.email).data || "",
      );
      const valid = await bcrypt.compare(
        typeof b.password === "string" && Buffer.byteLength(b.password) <= 72
          ? b.password
          : "",
        user?.password || dummy,
      );
      if (!user?.status || !valid) {
        await audit(user?.id ?? null, "login failed");
        return save("Invalid email or password", 401);
      }
      await issue(user.id);
      await q("UPDATE tbl_admins SET last_login_at=NOW() WHERE id=?", user.id);
      await audit(user.id, "login");
      const assigned = await q(
        "SELECT DISTINCT r.slug role,p.slug permission FROM tbl_admin_roles ar JOIN tbl_roles r ON r.id=ar.role_id LEFT JOIN tbl_role_permissions rp ON rp.role_id=r.id LEFT JOIN tbl_permissions p ON p.id=rp.permission_id WHERE ar.admin_id=? AND r.status=1",
        user.id,
      );
      return save({
        id: user.id,
        name: user.name,
        roles: [...new Set(assigned.map((x: any) => x.role))],
        permissions: assigned.map((x: any) => x.permission).filter(Boolean),
      });
    }
    if (route === "POST /auth/refresh" || route === "POST /auth/logout") {
      const row = await one(
        "SELECT t.*,a.status FROM tbl_refresh_tokens t JOIN tbl_admins a ON a.id=t.admin_id WHERE token_hash=? FOR UPDATE",
        digest(cookies.crs_r || ""),
      );
      if (
        key === "logout" ||
        !row?.status ||
        row.revoked_at ||
        row.expires_at <= new Date()
      ) {
        if (row) {
          await q(
            "UPDATE tbl_refresh_tokens SET revoked_at=NOW() WHERE token_family=? AND revoked_at IS NULL",
            row.token_family,
          );
          await audit(
            row.admin_id,
            key === "logout" ? "logout" : "refresh rejected",
          );
        }
        for (const c of ["crs_a", "crs_r"]) res.clearCookie(c, opts);
        return key === "logout" ? save() : save("Session expired", 401);
      }
      await q(
        "UPDATE tbl_refresh_tokens SET revoked_at=NOW() WHERE id=?",
        row.id,
      );
      await issue(row.admin_id, row.token_family, row.expires_at);
      return save();
    }
    let claim: jwt.JwtPayload;
    try {
      claim = jwt.verify(cookies.crs_a, env.JWT_SECRET, {
        algorithms: ["HS256"],
      }) as jwt.JwtPayload;
    } catch {
      return expired();
    }
    const uid = claim.uid;
    const user = await one(
      "SELECT " +
        fields +
        " FROM tbl_admins WHERE id=? AND status=1 AND EXISTS(SELECT 1 FROM tbl_refresh_tokens WHERE admin_id=? AND token_family=? AND revoked_at IS NULL AND expires_at>NOW())",
      uid,
      uid,
      claim.family,
    );
    if (!user) expired();
    const roles = await q(
      "SELECT r.* FROM tbl_roles r JOIN tbl_admin_roles ar ON ar.role_id=r.id WHERE ar.admin_id=? AND r.status=1",
      uid,
    );
    const root = roles.some(
      (r: any) => r.is_system && r.slug === "super-admin",
    );
    const perms = (
      await q(
        "SELECT DISTINCT p.slug FROM tbl_permissions p JOIN tbl_modules m ON p.module_id=m.id JOIN tbl_role_permissions rp ON rp.permission_id=p.id JOIN tbl_roles r ON r.id=rp.role_id JOIN tbl_admin_roles ar ON ar.role_id=r.id WHERE ar.admin_id=? AND r.status=1 AND m.status=1",
        uid,
      )
    ).map((p: any) => p.slug);
    const can = (slug: string) => root || perms.includes(slug);
    const guard = (slug: string) => {
      if (!can(slug)) fail();
    };
    if(area==='readers')return manageReaders(req,{q,guard,can,save,audit,uid,commit:()=>db.commit()})
    if (dataArea(area))
      return data(req, {
        q,
        guard,
        can,
        save,
        audit,
        uid,
        commit: () => db.commit(),
      });
    if (["contents", "media", "content-sources"].includes(area))
      return cms(req, res, {
        q,
        guard,
        can,
        save,
        audit,
        uid,
        commit: () => db.commit(),
      });
    const revoke = (target: number) =>
      q(
        "UPDATE tbl_refresh_tokens SET revoked_at=NOW() WHERE admin_id=? AND revoked_at IS NULL",
        target,
      );
    if (route === "GET /auth/me" || route === "GET /profile") {
      const modules = await q(
        "SELECT * FROM tbl_modules ORDER BY sort_order,id",
      );
      return save({
        ...user,
        roles,
        root,
        perms,
        modules: modules.filter(
          (m: any) =>
            m.status &&
            (m.slug.startsWith("contents-")
              ? can("contents.view") &&
                (m.slug !== "contents-create" || can("contents.create"))
              : can(m.slug + ".view") || m.slug === "profile" || !m.route),
        ),
      });
    }
    if (route === "PATCH /profile") {
      await q(
        "UPDATE tbl_admins SET name=?,mobile=? WHERE id=?",
        name.parse(b.name),
        mobile.parse(b.mobile),
        uid,
      );
      await audit(uid, "update", "profile", uid);
      return save();
    }
    if (route === "POST /auth/change-password") {
      if (
        !(await bcrypt.compare(
          z.string().parse(b.currentPassword),
          (await one("SELECT password FROM tbl_admins WHERE id=?", uid))
            .password,
        ))
      )
        fail(400, "Current password is incorrect");
      await q(
        "UPDATE tbl_admins SET password=? WHERE id=?",
        await bcrypt.hash(password.parse(b.password), 12),
        uid,
      );
      await revoke(uid);
      await audit(uid, "password changed");
      return save();
    }
    if (route === "GET /dashboard") {
      guard("dashboard.view");
      return save(
        await one(
          "SELECT (SELECT COUNT(*) FROM tbl_admins) administrators,(SELECT COUNT(*) FROM tbl_admins WHERE status=1) active,(SELECT COUNT(*) FROM tbl_roles) roles,(SELECT COUNT(*) FROM tbl_modules WHERE status=1) modules,(SELECT COUNT(*) FROM tbl_contents WHERE deleted_at IS NULL) total_content,(SELECT COUNT(*) FROM tbl_contents WHERE deleted_at IS NULL AND status='published') published,(SELECT COUNT(*) FROM tbl_contents WHERE deleted_at IS NULL AND status='draft') drafts,(SELECT COUNT(*) FROM tbl_contents WHERE deleted_at IS NULL AND status='pending_review') pending_review,(SELECT COUNT(*) FROM tbl_contents WHERE deleted_at IS NULL AND status='scheduled') scheduled,(SELECT COUNT(*) FROM tbl_content_sources WHERE status=1) active_sources,(SELECT COUNT(*) FROM tbl_media_library) media_items",
        ),
      );
    }
    if (route === "GET /system-health") {
      guard("system-health.view");
      const [dbOk, ai, models] = await Promise.all([
        database().catch(() => false),
        ml().catch(() => false),
        fetch(new URL("/api/v1/models/status", env.ML_SERVICE_URL), {
          signal: AbortSignal.timeout(3000),
        })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
      ]);
      return save({
        backend: true,
        database: dbOk,
        ml: ai,
        ready: models ? !!(models.loaded && models.trained) : null,
        checked: new Date(),
      });
    }
    if (route === "GET /permissions") {
      guard("roles.view");
      return save(
        await q(
          "SELECT p.*,m.name module FROM tbl_permissions p JOIN tbl_modules m ON m.id=p.module_id ORDER BY m.sort_order,p.id",
        ),
      );
    }
    if (isMaster(area)) return taxonomy(req, { q, guard, save, audit, uid });
    const slug = area === "admins" ? "admin-management" : area;
    if (!["admins", "roles", "modules", "audit-logs"].includes(area))
      fail(404, "Unknown endpoint");
    const table = area === "audit-logs" ? "tbl_audit_logs" : "tbl_" + area;
    const target = key ? id.parse(Number(key)) : 0;
    const cols = area === "admins" ? fields : "*";
    if (method === "GET" && !sub) {
      guard(slug + ".view");
      if (target) {
        const row = await one(
          "SELECT " + cols + " FROM " + table + " WHERE id=?",
          target,
        );
        if (!row) fail(404, "Record unavailable");
        if (area === "admins")
          row.roles = (
            await q(
              "SELECT role_id FROM tbl_admin_roles WHERE admin_id=?",
              target,
            )
          ).map((x: any) => x.role_id);
        if (area === "roles")
          row.permissions = (
            await q(
              "SELECT permission_id FROM tbl_role_permissions WHERE role_id=?",
              target,
            )
          ).map((x: any) => x.permission_id);
        return save(row);
      }
      const page = z.coerce
        .number()
        .int()
        .min(1)
        .max(100000)
        .parse(req.query.page || 1);
      const size = z.coerce
        .number()
        .int()
        .min(1)
        .max(500)
        .parse(req.query.size || 10);
      const search =
        "%" +
        z
          .string()
          .max(100)
          .parse(req.query.q || "") +
        "%";
      const where =
        " WHERE " +
        (area === "audit-logs"
          ? "description"
          : area === "admins"
            ? "CONCAT(name,' ',email)"
            : "name") +
        " LIKE ?" +
        (area !== "audit-logs" && ["0", "1"].includes(String(req.query.status))
          ? " AND status=" + Number(req.query.status)
          : "");
      const { total } = await one(
        "SELECT COUNT(*) total FROM " + table + where,
        search,
      );
      return save({
        items: await q(
          "SELECT " +
            cols +
            " FROM " +
            table +
            where +
            " ORDER BY " +
            (area === "modules" ? "sort_order,id" : "id DESC") +
            " LIMIT ? OFFSET ?",
          search,
          size,
          (page - 1) * size,
        ),
        total,
        page,
        size,
      });
    }
    if (area === "audit-logs") fail(405);
    const create = !target && method === "POST" && !sub;
    const reset =
      area === "admins" && sub === "reset-password" && method === "POST";
    const assignment =
      area === "roles" && sub === "permissions" && method === "PUT";
    const remove = method === "DELETE" && !sub && area !== "modules";
    if (
      !create &&
      !(
        target &&
        (reset ||
          assignment ||
          remove ||
          (method === "PATCH" &&
            (!sub || (area === "admins" && sub === "status"))))
      )
    )
      fail(405);
    const action = create
      ? "create"
      : remove
        ? "delete"
        : reset || assignment
          ? "manage"
          : "edit";
    guard(slug + "." + action);
    const old = target
      ? await one(
          "SELECT " + cols + " FROM " + table + " WHERE id=? FOR UPDATE",
          target,
        )
      : null;
    if (target && !old) fail(404, "Record unavailable");
    const status = z.coerce.number().int().min(0).max(1);
    const label = z.string().regex(/^[a-z][a-z0-9-]{1,59}$/);
    let entity = target;
    const write = async (values: Record<string, unknown>) => {
      if (!Object.keys(values).length) fail(400, "No changes supplied");
      if (create)
        entity = (await q("INSERT INTO " + table + " SET ?", values)).insertId;
      else await q("UPDATE " + table + " SET ? WHERE id=?", values, target);
    };
    if (area === "roles") {
      if (old?.is_system) fail(403, "System role is protected");
      if (
        !root &&
        target &&
        (await one("SELECT id FROM tbl_admin_roles WHERE role_id=?", target))
      )
        fail(403, "Only Super Admin can modify assigned roles");
      if (remove) {
        if (await one("SELECT id FROM tbl_admin_roles WHERE role_id=?", target))
          fail(409, "Role is assigned");
        await q("DELETE FROM tbl_role_permissions WHERE role_id=?", target);
        await q("DELETE FROM tbl_roles WHERE id=?", target);
      } else {
        if (!assignment) {
          const schema = z.object({
            name,
            slug: label,
            description: z.string().max(500).optional(),
            status,
          });
          await write(create ? schema.parse(b) : schema.partial().parse(b));
        }
        if (assignment || b.permissions !== undefined) {
          guard("roles.manage");
          const list = ids.parse(b.permissions);
          await q("DELETE FROM tbl_role_permissions WHERE role_id=?", entity);
          for (const pid of new Set(list)) {
            const p = await one(
              "SELECT slug FROM tbl_permissions WHERE id=?",
              pid,
            );
            if (!p || !can(p.slug)) fail();
            await q(
              "INSERT INTO tbl_role_permissions(role_id,permission_id) VALUES(?,?)",
              entity,
              pid,
            );
          }
        }
      }
    } else if (area === "admins") {
      if (!root && target) {
        if (
          target === uid ||
          (await one("SELECT id FROM tbl_admin_roles WHERE admin_id=?", target))
        )
          fail(403, "Only Super Admin can modify assigned accounts");
      }
      if (remove) {
        await q("DELETE FROM tbl_refresh_tokens WHERE admin_id=?", target);
        await q("DELETE FROM tbl_admin_roles WHERE admin_id=?", target);
        await q("DELETE FROM tbl_admins WHERE id=?", target);
      } else if (reset) {
        await write({
          password: await bcrypt.hash(password.parse(b.password), 12),
        });
        await revoke(target);
      } else {
        const schema = z.object({
          name,
          email,
          mobile: mobile.optional(),
          status,
        });
        const values: Record<string, unknown> = create
          ? schema.parse(b)
          : sub
            ? { status: status.parse(b.status) }
            : schema.partial().parse(b);
        if (create)
          values.password = await bcrypt.hash(password.parse(b.password), 12);
        if (Object.keys(values).length) await write(values);
        if (b.roles !== undefined && !sub) {
          if (!root) fail();
          await q("DELETE FROM tbl_admin_roles WHERE admin_id=?", entity);
          for (const rid of new Set(ids.parse(b.roles)))
            await q(
              "INSERT INTO tbl_admin_roles(admin_id,role_id) VALUES(?,?)",
              entity,
              rid,
            );
        }
        if (
          !create &&
          (values.status === 0 || (values.email && values.email !== old.email))
        )
          await revoke(entity);
      }
      if (
        !(await one(
          "SELECT a.id FROM tbl_admins a JOIN tbl_admin_roles ar ON a.id=ar.admin_id JOIN tbl_roles r ON r.id=ar.role_id WHERE a.status=1 AND r.slug='super-admin' AND r.is_system=1 AND r.status=1",
        ))
      )
        fail(409, "Keep one active Super Admin");
    } else {
      if (
        (!root &&
          old &&
          [
            "content-management",
            "media-management",
            "data-management",
            "media",
            "content-sources",
            "contents",
            "dashboard",
            "roles",
            "admin-management",
            "profile",
            "modules",
            "audit-logs",
            "settings",
            "system-health",
            "masters",
            "taxonomy-mapping",
            "profession-interests",
            "interest-categories",
          ].includes(old.slug)) ||
        (!root && old && isMaster(old.slug))
      )
        fail();
      const schema = z.object({
        name,
        slug: label,
        route: z
          .string()
          .regex(/^\/[a-z0-9-]+(?:\/[a-z0-9-]+)*$/)
          .max(190)
          .nullable(),
        icon: z.string().regex(/^[A-Za-z]{1,40}$/),
        sort_order: z.number().int().min(0).max(99999),
        status,
        parent_id: id.nullable(),
      });
      const data = create ? schema.parse(b) : schema.partial().parse(b);
      if (
        old &&
        ((data.slug && data.slug !== old.slug) ||
          ([
            "content-management",
            "media-management",
            "data-management",
            "media",
            "content-sources",
            "contents",
            "dashboard",
            "roles",
            "modules",
            "admin-management",
            "profile",
            "settings",
            "audit-logs",
            "system-health",
            "masters",
            "taxonomy-mapping",
            "profession-interests",
            "interest-categories",
            "categories",
            "subcategories",
            "tags",
            "content-types",
            "languages",
            "professions",
            "interests",
          ].includes(old.slug) &&
            data.route !== undefined &&
            data.route !== old.route))
      )
        fail(409, "Reserved module identity");
      let parent = data.parent_id;
      const seen = new Set([target]);
      while (parent) {
        if (seen.has(parent)) fail(409, "Circular module hierarchy");
        seen.add(parent);
        parent = (
          await one("SELECT parent_id FROM tbl_modules WHERE id=?", parent)
        )?.parent_id;
      }
      await write(data);
      if (create)
        for (const op of [
          "view",
          "create",
          "edit",
          "delete",
          "export",
          "manage",
        ])
          await q(
            "INSERT INTO tbl_permissions(module_id,name,slug) VALUES(?,?,?)",
            entity,
            op,
            data.slug + "." + op,
          );
    }
    await audit(
      remove && uid === entity && area === "admins" ? null : uid,
      reset ? "reset password" : action,
      area,
      entity,
    );
    return save({ id: entity }, create ? 201 : 200);
  }
  try {
    await handle();
  } catch (error: any) {
    await db.rollback();
    const status =
      error instanceof z.ZodError
        ? 400
        : error.code === "ER_DUP_ENTRY" ||
            error.code?.startsWith("ER_NO_REFERENCED")
          ? 409
          : error.status || 500;
    res.status(status).json({
      success: false,
      error:
        status === 400
          ? "Check the submitted fields"
          : error.status
            ? error.message
            : status === 409
              ? "Duplicate or invalid reference"
              : "Request failed",
    });
  } finally {
    db.release();
  }
});
