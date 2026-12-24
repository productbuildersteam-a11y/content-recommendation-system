import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { enterQA } from "./qa-guard.mjs";
await enterQA();
process.chdir("backend");
const { pool } = await import("../backend/src/services/health.ts");
const { taxonomy } = await import("../backend/src/routes/taxonomy.ts");
assert.equal(process.env.DB_PORT, "13306");

assert.equal(process.env.NODE_ENV, "development");
assert.equal(process.env.DB_NAME, "content_recommendation_db");
const db = await pool.getConnection();
const q = async (sql, ...params) => (await db.query(sql, params))[0];
const key = randomUUID();
try {
  await db.beginTransaction();
  const { insertId: source } = await q(
    "INSERT INTO tbl_professions(name,slug) VALUES(?,?)",
    key,
    key,
  );
  const { insertId: target } = await q(
    "INSERT INTO tbl_interests(name,slug) VALUES(?,?)",
    key,
    key,
  );
  const count = async () =>
    Number(
      (
        await q(
          "SELECT COUNT(*) n FROM tbl_profession_interests WHERE profession_id=?",
          source,
        )
      )[0].n,
    );
  const req = {
    method: "PUT",
    path: "/professions/" + source + "/interests",
    body: { mappings: [{ id: target, status: 1, relevance_weight: 0.3 }] },
  };
  await db.query("SAVEPOINT before_mapping");
  await assert.rejects(
    taxonomy(req, {
      q,
      uid: 0,
      guard() {},
      async audit() {
        assert.equal(await count(), 1);
        throw Error("Simulated audit failure");
      },
      save() {
        assert.fail("Unexpected commit");
      },
    }),
    /Simulated audit failure/,
  );
  await db.query("ROLLBACK TO SAVEPOINT before_mapping");
  assert.equal(await count(), 0);
  console.log("Mapping write rolled back after simulated audit failure");
} finally {
  await db.rollback();
  db.release();
  await pool.end();
}
