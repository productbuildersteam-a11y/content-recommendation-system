import { Router } from "express";
import cookieParser from "cookie-parser";
import bcrypt from "bcryptjs";
import { randomBytes, createHash } from "node:crypto";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { pool } from "../services/health";
import { env } from "../config/env";
import { fail, id, Query, Row, slug } from "../services/editorial";
import { readFeed, visiblePost } from "../services/discovery";
import type { Context } from "../services/library";
export const readers = Router();
const cookie = env.DB_PORT === 13306 ? "fieldnote_qa" : "fieldnote_session";
const opts = {
  path: "/api/v1/reader",
  httpOnly: true,
  sameSite: "strict" as const,
  secure: env.NODE_ENV === "production",
};
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const dummy = bcrypt.hashSync(randomBytes(32).toString("hex"), 12);
const password = z
  .string()
  .min(12)
  .refine((v) => Buffer.byteLength(v) <= 72);
const name = z.string().trim().min(2).max(90);
const credentials = z.strictObject({
  email: z.email().max(190).toLowerCase(),
  password,
});
const profile = z.strictObject({
  name,
  bio: z.string().trim().max(400),
  theme: z.enum(["system", "light", "dark"]),
});
const preferences = z.strictObject({
  profession_id: id.nullable(),
  interest_ids: z.array(id).max(50),
  personalized: z.boolean(),
});
const limit = (n: number) =>
  rateLimit({
    windowMs: 60000,
    limit: n,
    legacyHeaders: false,
    standardHeaders: true,
    message: { success: false, error: "Too many requests. Try again shortly." },
  });
readers.use(cookieParser(), (req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  if (
    req.method !== "GET" &&
    (req.get("origin") !== env.FRONTEND_URL ||
      req.get("X-Reader-Request") !== "1")
  )
    return res.status(403).json({ success: false, error: "Request rejected" });
  next();
});
readers.use(["/register", "/login", "/password"], limit(12));
readers.use(limit(300));
readers.use(async (req, res) => {
  const db = await pool.getConnection();
  const q: Query = async (sql, ...p) => (await db.query(sql, p))[0];
  const token = hash(String(req.cookies[cookie] || ""));
  const route = req.method + " " + req.path;
  try {
    await db.beginTransaction();
    const send = async (data: any, status = 200) => {
      await db.commit();
      res.status(status).json({ success: true, data });
    };
    const [session] = await q(
      "SELECT u.id,u.name,u.email,u.bio,u.theme,u.personalized,u.profession_id,u.onboarded FROM tbl_users u JOIN tbl_user_sessions s ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>UTC_TIMESTAMP() AND u.status=1" +
        (req.method === "GET" ? "" : " FOR UPDATE"),
      token,
    );
    const account = async (u: Row) => {
      const list = async (t: string, k: string) =>
        (
          await q(
            "SELECT " + k + "_id ref FROM tbl_user_" + t + " WHERE user_id=?",
            u.id,
          )
        ).map((x: Row) => x.ref);
      return {
        ...u,
        interests: await list("interests", "interest"),
        follows: await list("follows", "category"),
        topics: await list("topic_follows", "subcategory"),
      };
    };
    const issue = async (uid: number) => {
      const raw = randomBytes(32).toString("hex");
      await q(
        "DELETE FROM tbl_user_sessions WHERE token_hash=? OR expires_at<=UTC_TIMESTAMP()",
        token,
      );
      await q(
        "INSERT INTO tbl_user_sessions(user_id,token_hash,expires_at) VALUES(?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 7 DAY))",
        uid,
        hash(raw),
      );
      res.cookie(cookie, raw, { ...opts, maxAge: 604800000 });
    };
    if (route === "GET /me")
      return await send(session ? await account(session) : null);
    if (route === "GET /taxonomy")
      return await send({
        categories: await q(
          "SELECT id,name,slug,color,description FROM tbl_categories WHERE status=1 ORDER BY sort_order,name",
        ),
        topics: await q(
          "SELECT t.id,t.name,t.slug,t.category_id FROM tbl_subcategories t JOIN tbl_categories g ON g.id=t.category_id AND g.status=1 WHERE t.status=1 ORDER BY t.name",
        ),
        professions: await q(
          "SELECT id,name FROM tbl_professions WHERE status=1 ORDER BY name",
        ),
        interests: await q(
          "SELECT id,name FROM tbl_interests WHERE status=1 ORDER BY name",
        ),
        suggestions: await q(
          "SELECT profession_id,interest_id FROM tbl_profession_interests WHERE status=1",
        ),
      });
    if (route === "GET /feed")
      return await send(await readFeed(q, session, req.query));
    if (req.method === "GET" && req.path.startsWith("/posts/"))
      return await send(
        await readFeed(q, session, {}, slug.parse(req.path.slice(7))),
      );
    if (route === "POST /register") {
      const v = credentials.extend({ name }).parse(req.body);
      const { insertId } = await q("INSERT INTO tbl_users SET ?", {
        name: v.name,
        email: v.email,
        password_hash: await bcrypt.hash(v.password, 12),
      });
      await issue(insertId);
      return await send({ onboarded: false }, 201);
    }
    if (route === "POST /login") {
      const v = credentials.parse(req.body);
      const [u] = await q(
        "SELECT id,status,password_hash,onboarded FROM tbl_users WHERE email=? FOR UPDATE",
        v.email,
      );
      if (
        !(await bcrypt.compare(v.password, u?.password_hash || dummy)) ||
        !u?.status
      )
        fail("Invalid sign-in details", 401);
      await issue(u.id);
      return await send({ onboarded: !!u.onboarded });
    }
    if (route === "POST /logout") {
      await q("DELETE FROM tbl_user_sessions WHERE token_hash=?", token);
      res.clearCookie(cookie, opts);
      return await send({});
    }
    if (!session) fail("Sign in to continue", 401);
    const uid = session.id;
    if (route === "POST /password") {
      const v = z.strictObject({ current: password, password }).parse(req.body);
      const [u] = await q(
        "SELECT password_hash FROM tbl_users WHERE id=?",
        uid,
      );
      if (!(await bcrypt.compare(v.current, u.password_hash)))
        fail("Current password is incorrect", 403);
      await q(
        "UPDATE tbl_users SET password_hash=? WHERE id=?",
        await bcrypt.hash(v.password, 12),
        uid,
      );
      await q("DELETE FROM tbl_user_sessions WHERE user_id=?", uid);
      await issue(uid);
      return await send({});
    }
    if (route === "PATCH /profile") {
      await q(
        "UPDATE tbl_users SET ? WHERE id=?",
        profile.parse(req.body),
        uid,
      );
      return await send({});
    }
    if (route === "PUT /preferences") {
      const v = preferences.parse(req.body),
        ids = [...new Set(v.interest_ids)];
      if (
        v.profession_id &&
        !(
          await q(
            "SELECT id FROM tbl_professions WHERE id=? AND status=1",
            v.profession_id,
          )
        ).length
      )
        fail("Invalid profession");
      if (
        ids.length &&
        (
          await q(
            "SELECT id FROM tbl_interests WHERE id IN (?) AND status=1",
            ids,
          )
        ).length !== ids.length
      )
        fail("Choose active interests");
      await q(
        "UPDATE tbl_users SET profession_id=?,personalized=?,onboarded=1 WHERE id=?",
        v.profession_id,
        v.personalized,
        uid,
      );
      await q("DELETE FROM tbl_user_interests WHERE user_id=?", uid);
      if (ids.length)
        await q(
          "INSERT INTO tbl_user_interests(user_id,interest_id) VALUES ?",
          ids.map((i) => [uid, i]),
        );
      return await send({});
    }
    const m = req.path.match(/^\/(likes|saves|follows|topic_follows)\/(\d+)$/);
    if (m && ["PUT", "DELETE"].includes(req.method)) {
      const n = id.parse(Number(m[2])),
        table = "tbl_user_" + m[1],
        fk =
          m[1] === "follows"
            ? "category_id"
            : m[1] === "topic_follows"
              ? "subcategory_id"
              : "content_id";
      if (req.method === "PUT") {
        if (fk === "content_id") await visiblePost(q, n);
        else if (
          !(
            await q(
              fk === "category_id"
                ? "SELECT id FROM tbl_categories WHERE status=1 AND id=?"
                : "SELECT t.id FROM tbl_subcategories t JOIN tbl_categories g ON g.id=t.category_id AND g.status=1 WHERE t.status=1 AND t.id=?",
              n,
            )
          ).length
        )
          fail("Topic unavailable", 404);
        if (
          !(
            await q(
              "SELECT user_id FROM " +
                table +
                " WHERE user_id=? AND " +
                fk +
                "=?",
              uid,
              n,
            )
          ).length
        )
          await q("INSERT INTO " + table + " SET ?", { user_id: uid, [fk]: n });
      } else
        await q(
          "DELETE FROM " + table + " WHERE user_id=? AND " + fk + "=?",
          uid,
          n,
        );
      return await send({});
    }
    fail("Unknown endpoint", 404);
  } catch (e: any) {
    await db.rollback();
    const status =
      e instanceof z.ZodError
        ? 400
        : e.code === "ER_DUP_ENTRY"
          ? 409
          : e.status || 500;
    res
      .status(status)
      .json({
        success: false,
        error:
          status === 400
            ? "Check the submitted fields"
            : status === 409 && !e.status
              ? "Unable to register with that email"
              : e.status
                ? e.message
                : "Could not process request",
      });
  } finally {
    db.release();
  }
});
export async function manageReaders(
  req: import("express").Request,
  { q, guard, uid, audit, save }: Context,
) {
  guard("readers.view");
  if (req.method === "GET" && req.path === "/readers") {
    const word =
        "%" +
        z
          .string()
          .max(100)
          .parse(req.query.q || "") +
        "%",
      offset =
        (z.coerce
          .number()
          .int()
          .min(1)
          .max(100000)
          .parse(req.query.page || 1) -
          1) *
        25;
    const [metrics] = await q(
      "SELECT COUNT(*) total,COUNT(IF(status=1,1,NULL)) active,COUNT(IF(onboarded=1,1,NULL)) onboarded,(SELECT COUNT(*) FROM tbl_user_likes) likes,(SELECT COUNT(*) FROM tbl_user_saves) saves FROM tbl_users",
    );
    return save({
      metrics,
      items: await q(
        "SELECT u.id,u.name,u.email,p.name profession,u.onboarded,u.status,u.created_at FROM tbl_users u LEFT JOIN tbl_professions p ON p.id=u.profession_id WHERE u.name LIKE ? OR u.email LIKE ? ORDER BY u.id DESC LIMIT 25 OFFSET ?",
        word,
        word,
        offset,
      ),
    });
  }
  const m = req.path.match(/^\/readers\/(\d+)\/status$/);
  if (!m || req.method !== "PATCH") fail("Invalid request", 404);
  guard("readers.manage");
  const n = id.parse(Number(m[1])),
    status = z.boolean().parse(req.body?.active);
  if (!(await q("SELECT id FROM tbl_users WHERE id=? FOR UPDATE", n)).length)
    fail("Reader unavailable", 404);
  await q("UPDATE tbl_users SET status=? WHERE id=?", status, n);
  if (!status) await q("DELETE FROM tbl_user_sessions WHERE user_id=?", n);
  await audit(uid, status ? "enable" : "suspend", "readers", n);
  return save({});
}
