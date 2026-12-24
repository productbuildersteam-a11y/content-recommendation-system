import { checkDatabase, qa } from "./qa-guard.mjs";
import { seedReaders } from "../database/seeds/readers.mjs";
import { parse } from "dotenv";
import mysql from "mysql2/promise";
import fs from "node:fs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
const v = "005_readers.sql";
const statements = fs
  .readFileSync("database/migrations/" + v, "utf8")
  .split(";")
  .filter((s) => s.trim());
const tables = [
  "tbl_users",
  "tbl_user_sessions",
  "tbl_user_interests",
  "tbl_user_follows",
  "tbl_user_topic_follows",
  "tbl_user_likes",
  "tbl_user_saves",
];
process.chdir(qa);
const m = parse(fs.readFileSync("database/.env")),
  e = parse(fs.readFileSync("backend/.env"));
assert(
  e.DB_PORT === "13306" &&
    e.DB_NAME === "content_recommendation_db" &&
    e.DB_HOST === "127.0.0.1" &&
    e.DB_USER === "crs_runtime" &&
    e.QA_INSTANCE &&
    m.MIGRATION_USER === "root",
);
await checkDatabase(m.MIGRATION_PASSWORD);
const config = { host: e.DB_HOST, port: 13306, database: e.DB_NAME };
const runtime = await mysql.createConnection({
  ...config,
  user: e.DB_USER,
  password: e.DB_PASSWORD,
});
const db = await mysql.createConnection({
  ...config,
  user: m.MIGRATION_USER,
  password: m.MIGRATION_PASSWORD,
});
const q = async (sql, ...a) => (await db.query(sql, a))[0];
try {
  assert.equal((await q("SELECT DATABASE() d"))[0].d, e.DB_NAME);
  const old = (await q("SHOW TABLES")).map((x) => Object.values(x)[0]);
  const file = "before-005-" + Date.now() + ".sql";
  execFileSync(
    "C:/xampp/mysql/bin/mysqldump.exe",
    [
      "--no-defaults",
      "-h127.0.0.1",
      "-P13306",
      "-uroot",
      "--single-transaction",
      "--skip-lock-tables",
      "--skip-add-drop-table",
      "--hex-blob",
      "--result-file=" + file,
      e.DB_NAME,
    ],
    { env: { ...process.env, MYSQL_PWD: m.MIGRATION_PASSWORD } },
  );
  const dump = fs.readFileSync(file, "utf8");
  assert(
    old.every((t) => dump.includes("CREATE TABLE `" + t + "`")) &&
      dump.includes("Dump completed"),
  );
  console.log(file, old.length, "tables backed up");
  if (!(await q("SELECT id FROM tbl_migrations WHERE version=?", v)).length) {
    assert.equal(statements.length, tables.length);
    for (const [i, s] of statements.entries()) {
      assert(
        s.trim().startsWith("CREATE TABLE IF NOT EXISTS " + tables[i] + " ("),
      );
      await q(s);
    }
    await db.beginTransaction();
    await seedReaders(q);
    await q("INSERT INTO tbl_migrations(version) VALUES(?)", v);
    await db.commit();
  }
  for (const t of tables) {
    const rights =
      t === "tbl_users" ? "SELECT,INSERT,UPDATE" : "SELECT,INSERT,DELETE";
    await q(
      "GRANT " +
        rights +
        " ON content_recommendation_db." +
        t +
        " TO 'crs_runtime'@'localhost'",
    );
    const [rows] = await runtime.query(
      "SELECT privilege_type p FROM information_schema.table_privileges WHERE table_schema=DATABASE() AND table_name=?",
      [t],
    );
    assert.deepEqual(rows.map((r) => r.p).sort(), rights.split(",").sort());
  }
  console.log(
    "Verified migration, seeds and grants",
    await q("SELECT version FROM tbl_migrations"),
  );
} finally {
  await db.rollback();
  await db.end();
  await runtime.end();
}
