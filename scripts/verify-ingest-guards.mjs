import assert from "node:assert/strict";
import { enterQA } from "./qa-guard.mjs";
import { createRequire } from "node:module";
import { parse } from "dotenv";
import mysql from "mysql2/promise";
import fs from "node:fs";
import { randomUUID } from "node:crypto";
await enterQA();
const m = parse(fs.readFileSync("database/.env"));
process.chdir("backend");
const require = createRequire(import.meta.url);
const {
  remote,
  getRemote,
  safeName,
} = require("../.qa-13306/backend/dist/services/providers");
const { csvCell } = require("../.qa-13306/backend/dist/routes/data");
const {
  write,
  detail,
  mappingTable,
} = require("../.qa-13306/backend/dist/services/editorial");
assert.equal(process.env.DB_PORT, "13306");
for (const dest of [
  "https://127.0.0.1",
  "https://169.254.169.254",
  "https://10.0.1.3",
  "http://example.org",
])
  await assert.rejects(() => getRemote(dest, {}, 1000));
assert.throws(() => safeName("../file.csv"));
assert(csvCell(" =123").startsWith("\"'"));
await assert.rejects(
  () =>
    remote({
      connector_type: "kaggle",
      configuration_json: '{"identifier":"user/test"}',
    }),
  /Configure/,
);
process.env.INGEST_ENDPOINTS = "https://example.org/data";
const config = {
  connector_type: "api",
  configuration_json: JSON.stringify({
    identifier: process.env.INGEST_ENDPOINTS,
    pages: 3,
    pageParam: "page",
    path: "items",
  }),
};
const r = await remote(config, true, async (url) => ({
  json: () => ({ items: [{ page: new URL(url).searchParams.get("page") }] }),
}));
assert.deepEqual(
  JSON.parse(r.bytes.toString()).map((x) => x.page),
  ["1", "2", "3"],
);
await assert.rejects(
  () =>
    remote(config, true, async () => {
      throw Object.assign(Error("rate"), { status: 429 });
    }),
  { status: 429 },
);
console.log(
  "SSRF, paths, CSV, Kaggle missing credentials, synthetic pagination and rate failure passed",
);
process.env.INGEST_KAGGLE_FIXTURE = "fixture-only";
const kaggle = {
  connector_type: "kaggle",
  credential_reference: "FIXTURE",
  configuration_json: JSON.stringify({
    identifier: "owner/test",
    file: "sample.csv",
  }),
};
const fake = async (url, h) => {
  assert.equal(h.Authorization, "Bearer fixture-only");
  if (url.includes("/view/"))
    return {
      json: () => ({
        currentVersionNumber: 2,
        title: "Sample",
        licenseName: "Example",
      }),
    };
  assert(url.endsWith("datasetVersionNumber=2"));
  if (url.includes("/list/"))
    return { json: () => ({ files: [{ name: "sample.csv" }] }) };
  assert(url.includes("/download/owner/test/sample.csv"));
  return { bytes: Buffer.from("id,title\n1,Synthetic") };
};
assert.equal((await remote(kaggle, false, fake)).files.length, 1);
assert.equal((await remote(kaggle, true, fake)).revision, "2");
delete process.env.INGEST_KAGGLE_FIXTURE;
const rss = {
  connector_type: "rss",
  configuration_json: JSON.stringify({
    identifier: process.env.INGEST_ENDPOINTS,
  }),
  validators: JSON.stringify({ "If-None-Match": "fixture" }),
};
assert(
  (
    await remote(rss, true, async (url, h) => ({
      unchanged: h["If-None-Match"] === "fixture",
    }))
  ).unchanged,
);
console.log(
  "Synthetic Kaggle metadata, authorization header, version and selected download plus RSS conditional GET passed",
);
const db = await mysql.createConnection({
  host: "127.0.0.1",
  port: 13306,
  user: m.MIGRATION_USER,
  password: m.MIGRATION_PASSWORD,
  database: "content_recommendation_db",
});
const q = async (sql, ...args) => (await db.query(sql, args))[0];
try {
  assert.equal(
    (await q("SELECT DATABASE() d"))[0].d,
    "content_recommendation_db",
  );
  await q(
    "CREATE TEMPORARY TABLE content_recommendation_db.tbl_content_categories_recovered LIKE content_recommendation_db.tbl_content_categories",
  );
  await db.beginTransaction();
  const key = randomUUID();
  const uid = (
    await q(
      "INSERT INTO tbl_admins(name,email,password,status) VALUES(?,?,?,0)",
      key,
      key + "@example.invalid",
      "disabled",
    )
  ).insertId;
  const src = (
    await q("INSERT INTO tbl_content_sources SET ?", {
      name: key,
      slug: key,
      source_type: "manual",
      reuse_permission: "permitted",
      attribution_text: "Synthetic test",
    })
  ).insertId;
  const sub = (
    await q(
      "SELECT id,category_id FROM tbl_subcategories WHERE status=1 LIMIT 1",
    )
  )[0];
  const first = async (t) =>
    (await q("SELECT id FROM tbl_" + t + " WHERE status=1 LIMIT 1"))[0].id;
  for (const mode of ["0", "1"]) {
    process.env.CMS_RECOVERED_CATEGORIES = mode;
    const input = {
      title: key + mode,
      slug: key + mode,
      source_id: src,
      content_type_id: await first("content_types"),
      language_id: await first("languages"),
      content_format: "text",
      content: key + mode,
      category_ids: [sub.category_id],
      primary_category_id: sub.category_id,
      subcategory_ids: [sub.id],
      interest_ids: [await first("interests")],
      profession_ids: [await first("professions")],
    };
    const id = await write(q, input, uid);
    const row = await detail(q, id);
    for (const k of [
      "category_ids",
      "subcategory_ids",
      "interest_ids",
      "profession_ids",
    ])
      assert.deepEqual(row[k], input[k]);
    assert.equal(row.status, "draft");
    assert.equal(
      (
        await q(
          "SELECT content_id FROM " +
            mappingTable("categories") +
            " WHERE content_id=?",
          id,
        )
      ).length,
      1,
    );
    console.log(mappingTable("categories"), "draft relationships verified");
  }
} finally {
  await db.rollback();
  await db.end();
}
