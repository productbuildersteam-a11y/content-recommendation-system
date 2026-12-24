import { chromium, request } from "playwright";

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { parse } from "dotenv";
import { readFileSync } from "node:fs";
import mysql from "mysql2/promise";

import bcrypt from "bcryptjs";
import { enterQA } from "./qa-guard.mjs";
await enterQA();
const env = parse(readFileSync("backend/.env")),
  m = parse(readFileSync("database/.env"));
assert.equal(env.DB_NAME, "content_recommendation_db");
assert.equal(env.NODE_ENV, "development");
const db = await mysql.createConnection({
  host: env.DB_HOST,
  port: +env.DB_PORT,
  user: m.MIGRATION_USER,
  password: m.MIGRATION_PASSWORD,
  database: env.DB_NAME,
});
const q = async (s, ...p) => (await db.query(s, p))[0];
const key = "qa" + randomBytes(6).toString("hex"),
  email = key + "@example.invalid",
  password = randomBytes(24).toString("hex"),
  second = "other" + email;
const origin = env.ADMIN_URL,
  base = "http://localhost:" + env.PORT + "/api/v1/";
const headers = { Origin: origin, "X-Admin-Request": "1" };
const client = await request.newContext({ extraHTTPHeaders: headers });
const limited = await request.newContext({ extraHTTPHeaders: headers });
let browser,
  role,
  count = 0;
const admins = [];
async function call(path, method = "GET", data, status = 200, c = client) {
  const r = await c.fetch(
    base + (path.startsWith("public/") ? "" : "admin/") + path,
    { method, data, maxRetries: method === "GET" ? 2 : 0 },
  );
  assert.equal(
    r.status(),
    status,
    method +
      " " +
      path +
      " got " +
      r.status() +
      (r.status() >= 400 ? " " + (await r.text()).slice(0, 140) : ""),
  );
  count++;
  return (await r.json()).data;
}
try {
  const [{ id: root }] = await q(
    "SELECT id FROM tbl_roles WHERE is_system=1 AND slug='super-admin'",
  );
  role = (await q("INSERT INTO tbl_roles(name,slug) VALUES(?,?)", key, key))
    .insertId;
  for (const [mail, r] of [
    [email, root],
    [second, role],
  ]) {
    const id = (
      await q(
        "INSERT INTO tbl_admins(name,email,password) VALUES(?,?,?)",
        key,
        mail,
        await bcrypt.hash(password, 12),
      )
    ).insertId;
    admins.push(id);
    await q("INSERT INTO tbl_admin_roles(admin_id,role_id) VALUES(?,?)", id, r);
  }
  await call("categories", "GET", undefined, 401);
  await call("auth/login", "POST", { email, password });
  await call("auth/login", "POST", { email: second, password }, 200, limited);
  await call("data-connectors", "GET", undefined, 403, limited);
  const source = (
    await q("INSERT INTO tbl_content_sources SET ?", {
      name: "Synthetic QA " + key,
      slug: key,
      source_type: "manual",
      attribution_text: "Original synthetic fixtures",
      reuse_permission: "permitted",
    })
  ).insertId;
  const o = await call("datasets/options");
  const configuration = {
    identifier: key,
    storage: true,
    purpose: "corpus",
    limit: 25,
    language_id: o.taxonomy.language[0].id,
    content_type_id: o.taxonomy.content_type.find(
      (r) => r.name.toLowerCase() === "article",
    ).id,
  };
  const cid = (
    await call("data-connectors", "POST", {
      name: key,
      slug: key,
      connector_type: "local",
      content_source_id: source,
      configuration,
    })
  ).id;
  const data = JSON.parse(readFileSync("../fixtures/synthetic.json"));
  for (const row of data) {
    row.content += " " + key;
    row.title += " " + key;
  }
  const upload = async (rows) =>
    (
      await call("datasets/upload", "POST", {
        connector_id: cid,
        files: [
          {
            name: "sample.json",
            data: Buffer.from(JSON.stringify(rows)).toString("base64"),
          },
        ],
      })
    ).id;
  const wait = async (id) => {
    for (let i = 0; i < 70; i++) {
      await new Promise((r) => setTimeout(r, 1800));
      const j = await call("import-jobs/" + id);
      if (["completed", "completed_with_errors", "failed"].includes(j.status)) {
        console.log(
          j.job_type,
          j.status,
          j.valid_records,
          j.invalid_records,
          j.duplicate_records,
          j.imported_records,
          j.failed_records,
          j.last_error,
        );
        return j;
      }
    }
    throw Error("Timeout");
  };
  const validate = async (id) => {
    await call("datasets/" + id + "/mappings", "PUT", {
      fields: Object.keys(data[0]).map((k) => ({
        source_column: k,
        target_field: k,
      })),
    });
    return wait((await call("datasets/" + id + "/validate", "POST", {})).id);
  };
  await call(
    "datasets/upload",
    "POST",
    { connector_id: cid, files: [{ name: "../blocked.csv", data: "QQ==" }] },
    422,
  );
  await call(
    "datasets/upload",
    "POST",
    { connector_id: cid, files: [{ name: "invalid.json", data: "QQ==" }] },
    422,
  );
  const dataset = await upload(data);
  assert.equal((await call("datasets/" + dataset + "/preview")).rows.length, 6);
  await call("datasets/" + dataset + "/mappings", "PUT", {
    fields: Object.keys(data[0]).map((k) => ({
      source_column: k,
      target_field: k,
    })),
  });
  const ticket = await call("datasets/" + dataset + "/validate", "POST", {});
  for (const action of ["pause", "resume", "cancel", "retry"])
    await call("import-jobs/" + ticket.id + "/" + action, "POST", {});
  assert.equal((await wait(ticket.id)).valid_records, 6);
  console.log("Pause, resume, cancel, retry and validation passed");
  const rows = await call("import-staging?dataset_id=" + dataset);
  for (const r of rows) {
    const cl = JSON.parse(r.classification_json);
    console.log(r.row_number, cl.scores);
    assert(cl.ids.category_ids.length);
  }
  await call("import-staging/bulk-review", "POST", {
    action: "approve",
    ids: rows.map((r) => r.id),
  });
  const preview = await call("datasets/" + dataset + "/preview");
  assert.equal(preview.summary.ready, 6);
  await call(
    "datasets/" + dataset + "/import",
    "POST",
    { confirm: false },
    422,
  );
  const j = await wait(
    (await call("datasets/" + dataset + "/import", "POST", { confirm: true }))
      .id,
  );
  assert.equal(j.imported_records, 6);
  const imported = await q(
    "SELECT c.id,c.status,c.source_id,c.visibility FROM tbl_contents c JOIN tbl_imported_content_records i ON i.content_id=c.id WHERE i.dataset_id=?",
    dataset,
  );
  assert(
    imported.every(
      (r) =>
        r.status === "draft" &&
        r.source_id === source &&
        r.visibility === "private",
    ),
  );
  assert.equal((await validate(await upload(data))).duplicate_records, 6);
  const check = await call("contents/" + imported[0].id);
  assert.equal(check.import_job_id, j.id);
  assert(check.category_ids.length);
  await call(
    "dataset-exports",
    "POST",
    { purpose: "corpus", format: "csv" },
    422,
  );
  const updated = await upload([
    { ...data[0], content: "Synthetic update " + key },
  ]);
  await validate(updated);
  const [candidate] = await call("import-staging?dataset_id=" + updated);
  assert.equal(candidate.duplicate_status, "update");
  await call("import-staging/" + candidate.id + "/approve", "POST", {}, 422);
  await call("import-staging/" + candidate.id + "/approve", "POST", {
    revise: true,
  });
  const revised = await wait(
    (await call("datasets/" + updated + "/import", "POST", { confirm: true }))
      .id,
  );
  assert.equal(revised.imported_records, 1);
  const [revision] = await call("import-jobs/" + revised.id + "/records");
  assert(imported.some((x) => x.id === revision.content_id));
  assert.equal((await call("contents/" + revision.content_id)).status, "draft");
  console.log(
    "Explicit draft revision, export refusal and confirmation guards verified",
  );
  browser = await chromium.launch({ channel: "chrome", headless: true });
  for (const width of [1366, 390]) {
    const page = await browser.newPage({
      viewport: { width, height: 850 },
      storageState: await client.storageState(),
    });
    page.setDefaultTimeout(90000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    for (const path of [
      "dashboard",
      "connectors",
      "github",
      "huggingface",
      "kaggle",
      "file-import",
      "rss",
      "api-connectors",
      "datasets",
      "import",
      "classification-rules",
      "schedules",
      "staging?dataset_id=" + dataset,
      "datasets/" + dataset,
      "import-history/" + j.id,
      "exports",
      "error-logs",
    ]) {
      await page.goto(origin + "/data/" + path);
      await page.locator(".ingest article").first().waitFor();
      await page
        .waitForLoadState("networkidle", { timeout: 15000 })
        .catch(() => {});
      assert.equal(
        await page.locator(".ingest [role=alert]").count(),
        0,
        path + " API error",
      );
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
        "overflow " + path,
      );
    }
    assert.deepEqual(errors, []);
    console.log("Chrome", width, "passed");
  }
  console.log("Verified", count, "API responses, dataset", dataset);
} finally {
  await browser?.close();
  for (const a of admins) {
    await q("DELETE FROM tbl_refresh_tokens WHERE admin_id=?", a);
    await q("DELETE FROM tbl_admin_roles WHERE admin_id=?", a);
    await q("DELETE FROM tbl_admins WHERE id=?", a);
  }
  if (role) await q("DELETE FROM tbl_roles WHERE id=?", role);
  await db.end();
  await client.dispose();
  await limited.dispose();
}
