import mysql from "mysql2/promise";
import { parse } from "dotenv";
import fs from "node:fs";
import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";
import { z } from "zod";
const read = (f) => fs.readFileSync(f, "utf8");
const path = "backend/.env";
const e = parse(read(path));
const file = "database/.env";
const random = () => randomBytes(40).toString("hex");
if (e.DB_NAME !== "content_recommendation_db")
  throw Error("Unexpected database");
if (!fs.existsSync(file))
  fs.writeFileSync(
    file,
    "MIGRATION_USER=" +
      e.DB_USER +
      "\nMIGRATION_PASSWORD=" +
      JSON.stringify(e.DB_PASSWORD) +
      "\nRUNTIME_PASSWORD=" +
      random() +
      "\n",
    { flag: "wx" },
  );
const m = parse(read(file));
const db = await mysql.createConnection({
  host: e.DB_HOST,
  port: +e.DB_PORT,
  user: m.MIGRATION_USER,
  password: m.MIGRATION_PASSWORD,
  database: "content_recommendation_db",
});
const q = async (s, ...args) => (await db.query(s, args))[0];
const { tables, seedData } = await import("../database/seeds/data.mjs");
const cmd = process.argv[2];
try {
  if (cmd === "migrate") {
    if (
      e.DB_PORT !== "13306" ||
      !e.QA_INSTANCE ||
      e.DB_HOST !== "127.0.0.1" ||
      (await q("SELECT @@port p"))[0].p !== 13306
    )
      throw Error("Isolated migration required");
    for (const v of fs
      .readdirSync("database/migrations")
      .filter((x) => x.endsWith(".sql"))
      .sort()) {
      const statements = read("database/migrations/" + v)
        .split(";")
        .filter((x) => x.trim());
      if (v.startsWith("001")) await q(statements.shift());
      if ((await q("SELECT id FROM tbl_migrations WHERE version=?", v)).length)
        continue;
      for (const s of statements) await q(s);
      await q("INSERT INTO tbl_migrations(version) VALUES(?)", v);
    }

    const runtime = await mysql.createConnection({
      host: e.DB_HOST,
      port: +e.DB_PORT,
      user: e.DB_USER,
      password: e.DB_PASSWORD,
      database: e.DB_NAME,
    });
    try {
      if (e.DB_USER !== "crs_runtime") throw Error("Project runtime required");
      for (const t of tables)
        await runtime.query(
          "SELECT id FROM content_recommendation_db." + t + " LIMIT 0",
        );
    } finally {
      await runtime.end();
    }
  } else {
    await db.beginTransaction();
    if (cmd === "cms") {
      const { seedCMS } = await import("../database/seeds/cms.mjs");
      await seedCMS(q);
      await seedData(q);
      if(e.DB_PORT==='13306'){const {seedReaders}=await import('../database/seeds/readers.mjs'); await seedReaders(q)}
    } else if (cmd === "taxonomy") {
      const { seedTaxonomy } = await import("../database/seeds/taxonomy.mjs");
      await seedTaxonomy(q);
    } else if (cmd === "seed") {
      await q(
        "INSERT INTO tbl_roles(name,slug,is_system) VALUES('Super Admin','super-admin',1) ON DUPLICATE KEY UPDATE id=id",
      );
      for (const [slug, name, icon] of Object.entries({
        dashboard: "Dashboard",
        "admin-management": "Admin management",
        roles: "Roles & permissions",
        modules: "Module management",
        "system-health": "System health",
        "audit-logs": "Audit logs",
        settings: "Settings",
        profile: "My profile",
      }).map(([k, n], i) => [k, n, i])) {
        await q(
          "INSERT INTO tbl_modules(name,slug,route,icon,sort_order) VALUES(?,?,?,?,?) ON DUPLICATE KEY UPDATE id=id",
          name,
          slug,
          "/" + slug,
          [
            "Grid",
            "Users",
            "Shield",
            "Boxes",
            "Activity",
            "History",
            "Settings",
            "User",
          ][icon],
          icon * 10,
        );
        const [{ id }] = await q(
          "SELECT id FROM tbl_modules WHERE slug=?",
          slug,
        );
        for (const action of [
          "view",
          "create",
          "edit",
          "delete",
          "export",
          "manage",
        ])
          await q(
            "INSERT INTO tbl_permissions(module_id,name,slug) VALUES(?,?,?) ON DUPLICATE KEY UPDATE id=id",
            id,
            action,
            slug + "." + action,
          );
      }
    } else {
      const data = {
        ...parse(
          fs.existsSync("database/.env.super")
            ? read("database/.env.super")
            : "",
        ),
        ...process.env,
      };
      const email = z
        .email()
        .max(190)
        .parse(data.SUPER_ADMIN_EMAIL)
        .toLowerCase();
      const name = z
        .string()
        .trim()
        .min(1)
        .max(100)
        .parse(data.SUPER_ADMIN_NAME);
      const pass = z.string().min(12).parse(data.SUPER_ADMIN_PASSWORD);
      if (Buffer.byteLength(pass) > 72) throw Error();
      const [{ id }] = await q(
        "SELECT id FROM tbl_roles WHERE slug='super-admin' AND is_system=1 FOR UPDATE",
      );
      const [old] = await q("SELECT id FROM tbl_admins WHERE email=?", email);
      if (old) {
        if (
          !(
            await q(
              "SELECT id FROM tbl_admin_roles WHERE admin_id=? AND role_id=?",
              old.id,
              id,
            )
          ).length
        )
          throw Error();
        console.log("Already provisioned");
      } else {
        const { insertId } = await q(
          "INSERT INTO tbl_admins(name,email,password) VALUES(?,?,?)",
          name,
          email,
          await bcrypt.hash(pass, 12),
        );
        await q(
          "INSERT INTO tbl_admin_roles(admin_id,role_id) VALUES(?,?)",
          insertId,
          id,
        );
        await q(
          "INSERT INTO tbl_audit_logs(admin_id,action,module) VALUES(?,'bootstrap','admins')",
          insertId,
        );
      }
    }
    await db.commit();
  }
  console.log(cmd, "complete");
} catch (err) {
  await db.rollback();
  console.error(
    "Check local configuration and migration order",
    err.code || "invalid input",
  );
  process.exitCode = 1;
} finally {
  await db.end();
}
