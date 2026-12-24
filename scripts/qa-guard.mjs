import assert from "node:assert/strict";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "dotenv";
import mysql from "mysql2/promise";
export const root = fileURLToPath(new URL("../", import.meta.url));
export const qa = path.join(root, ".qa-13306");
export async function checkDatabase(password) {
  const db = await mysql.createConnection({
    host: "127.0.0.1",
    port: 13306,
    user: "root",
    password,
    connectTimeout: 4000,
  });
  try {
    const [[row]] = await db.query("SELECT @@port port,@@datadir dir");
    assert.equal(+row.port, 13306);
    assert.equal(
      fs.realpathSync(row.dir).toLowerCase(),
      path.resolve(qa, "data").toLowerCase(),
    );
  } finally {
    await db.end();
  }
}
export async function prepareQA() {
  process.chdir(qa);
  const e = parse(fs.readFileSync("backend/.env"));
  const m = parse(fs.readFileSync("database/.env"));
  assert.equal(e.DB_HOST, "127.0.0.1");
  assert.equal(e.DB_PORT, "13306");
  assert.equal(e.DB_NAME, "content_recommendation_db");
  assert.equal(e.CMS_UPLOAD_DIR, "../uploads/cms");
  assert.equal(e.PORT, "15000");
  assert.match(e.QA_INSTANCE, /^[a-f0-9]{80}$/);
  for (const [dir, port] of [
    ["admin", "13001"],
    ["frontend", "13000"],
  ]) {
    const web = parse(fs.readFileSync(dir + "/.env"));
    assert.equal(web.PORT, port);
    assert.equal(web.NEXT_PUBLIC_API_URL, "http://localhost:15000/api/v1");
  }
  assert.equal(e.ADMIN_URL, "http://localhost:13001");
  assert.equal(m.MIGRATION_USER, "root");
  await checkDatabase(m.MIGRATION_PASSWORD);
  assert.equal(e.DB_USER, "crs_runtime");
  return e;
}
export async function enterQA() {
  const e = await prepareQA();
  const response = await fetch("http://localhost:15000/api/v1/health/qa", {
    signal: AbortSignal.timeout(5000),
  });
  assert(response.ok, "Dedicated QA backend required");
  assert.equal((await response.json()).instance, e.QA_INSTANCE);
}
