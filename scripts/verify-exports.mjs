import { enterQA } from "./qa-guard.mjs";
import { createRequire } from "node:module";
import { randomUUID, createHash } from "node:crypto";
import assert from "node:assert/strict";
await enterQA();
process.chdir("backend");
const require = createRequire(import.meta.url);
const { data } = require("../backend/dist/routes/data");
const { pool } = require("../backend/dist/services/health");
const db = await pool.getConnection();
const q = async (sql, ...params) => (await db.query(sql, params))[0];
try {
  const [target] = await q("SELECT DATABASE() d,@@port p");
  assert.equal(target.d, "content_recommendation_db");
  assert.equal(target.p, 13306);
  await db.beginTransaction();
  const key = randomUUID();
  const create = async (t, v) =>
    (await q("INSERT INTO content_recommendation_db.tbl_" + t + " SET ?", v))
      .insertId;
  const uid = await create("admins", {
    name: key,
    email: key + "@example.invalid",
    password: "disabled",
    status: 0,
  });
  const content_source_id = await create("content_sources", {
    name: key,
    slug: key,
    source_type: "manual",
    reuse_permission: "permitted",
    attribution_text: "Synthetic",
  });
  const first = async (t) =>
    (await q("SELECT id FROM tbl_" + t + " WHERE status=1 LIMIT 1"))[0].id;
  let result;
  const call = async (purpose, format) =>
    data(
      {
        method: "POST",
        path: "/dataset-exports",
        body: { purpose, format },
        query: {},
      },
      {
        q,
        uid,
        guard: (p) =>
          assert(["data-exports.view", "data-exports.export"].includes(p)),
        audit: async () => {},
        save: async (value) => {
          result = value;
        },
      },
    );
  for (const purpose of ["benchmark", "classification", "evaluation"]) {
    const defaults = { storage: true, ml: true, purpose };
    const connector_id = await create("data_connectors", {
      name: purpose,
      slug: key + purpose,
      connector_type: "local",
      content_source_id,
      configuration_json: JSON.stringify(defaults),
    });
    const dataset_id = await create("datasets", {
      connector_id,
      content_source_id,
      name: purpose,
      dataset_type: purpose,
      reuse_permission: "permitted",
      settings: JSON.stringify({ defaults }),
    });
    const record = {
      title: "=Synthetic",
      content: key + purpose,
      language_id: await first("languages"),
      content_type_id: await first("content_types"),
      content_hash: createHash("sha256")
        .update(key + purpose)
        .digest("hex"),
      word_count: 1,
      reading_time: 1,
    };
    const ids = {
      category_ids: [await first("categories")],
      subcategory_ids: [],
      profession_ids: [],
      tag_ids: [],
      interest_ids: [],
    };
    await create("import_staging", {
      dataset_id,
      row_number: 1,
      validation_status: "valid",
      review_status: "approved",
      duplicate_status: "none",
      normalized_data_json: JSON.stringify(record),
      classification_json: JSON.stringify({ ids }),
      raw_data_json: '{"excluded":"secret-test-marker"}',
    });
    for (const format of ["csv", "jsonl"]) {
      await call(purpose, format);
      assert.equal(result.manifest.count, 1);
      assert.equal(
        result.manifest.checksum,
        createHash("sha256").update(result.data).digest("hex"),
      );
      assert(!result.data.includes("secret-test-marker"));
      assert(result.data.includes(key + purpose));
      if (format === "csv") assert(result.data.includes("'=Synthetic"));
      else assert.equal(JSON.parse(result.data).content_id, null);
    }
    console.log(
      purpose,
      "CSV and JSONL manifest, formula protection, separation passed",
    );
  }
  await assert.rejects(() => call("corpus", "csv"), { status: 422 });
  console.log("No staging data entered corpus");
} finally {
  await db.rollback();
  db.release();
  await pool.end();
}
