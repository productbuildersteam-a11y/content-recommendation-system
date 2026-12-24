import { chromium, request } from "playwright";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { parse } from "dotenv";
import { readFileSync, unlinkSync } from "node:fs";
import mysql from "mysql2/promise";
import sharp from "sharp";
import { PDFDocument } from "pdf-lib";
import path from "node:path";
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
const admins = [],
  resources = [
    "categories",
    "subcategories",
    "professions",
    "interests",
    "tags",
    "content-types",
    "languages",
  ];
const table = (x) => "tbl_" + x.replace("-", "_");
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
const snapshot = async () =>
  Promise.all(
    ["admins", "role_permissions", "modules", "permissions", ...resources].map(
      (x) => q("SELECT id FROM " + table(x) + " ORDER BY id"),
    ),
  );
try {
  const before = await snapshot();
  for (const op of ["migrate", "cms"])
    for (let i = 0; i < 2; i++)
      execFileSync(process.execPath, ["scripts/db.mjs", op]);
  assert.deepEqual(await snapshot(), before);
  console.log("Migration, seed and access baselines unchanged");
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
  await call("categories", "GET", undefined, 403, limited);
  await q(
    "INSERT INTO tbl_role_permissions(role_id,permission_id) SELECT ?,id FROM tbl_permissions WHERE slug='categories.view'",
    role,
  );

  await q(
    "INSERT INTO tbl_role_permissions(role_id,permission_id) SELECT ?,id FROM tbl_permissions WHERE slug='contents.view'",
    role,
  );
  await call("roles");
  await call("permissions");
  await call("categories", "GET", undefined, 200, limited);
  await call("contents", "GET", undefined, 200, limited);
  await call("contents", "POST", {}, 403, limited);
  const { id: source } = await call(
    "content-sources",
    "POST",
    {
      name: key,
      slug: key,
      source_type: "website",
      reuse_permission: "restricted",
      attribution_text: "Example",
    },
    201,
  );
  const o = await call("contents/options");
  const sub = o.subcategories[0],
    category = sub.category_id;
  const doc = await PDFDocument.create();
  doc.addPage();
  const image = await sharp({
    create: { width: 10, height: 10, channels: 3, background: "green" },
  })
    .png()
    .toBuffer();
  await call(
    "media/upload",
    "POST",
    { name: "fake.png", data: "data:image/png;base64,YWJj" },
    422,
  );
  await call(
    "media/upload",
    "POST",
    { name: "unsafe.svg", data: "data:image/svg+xml;base64,YWJj" },
    400,
  );
  const {
    items: [thumb, pdf],
  } = await call(
    "media/upload",
    "POST",
    {
      files: [
        {
          name: key + ".png",
          data: "data:image/png;base64," + image.toString("base64"),
        },
        {
          name: key + ".pdf",
          data:
            "data:application/pdf;base64," +
            Buffer.from(await doc.save()).toString("base64"),
        },
      ],
    },
    201,
  );
  await call("media/" + thumb.id, "PATCH", { alt_text: key });
  await call("media/" + thumb.id + "/file", "GET", undefined, 403, limited);
  const media = "public/media/" + thumb.id + "/file";
  assert.equal((await client.get(base + media)).status(), 404);
  const body = {
    title: key,
    slug: key,
    source_id: source,
    content_type_id: o.content_types.find((t) => t.slug === "article").id,
    language_id: o.languages[0].id,
    content:
      '<p onclick="bad()">' +
      key +
      '</p><script>alert(1)</script><img src="https://example.invalid/e.png">',
    external_id: key,
    canonical_url: "https://example.invalid/" + key + "?utm_source=a",
    category_ids: [category],
    primary_category_id: category,
    subcategory_ids: [sub.id],
    interest_ids: o.interests.slice(0, 2).map((x) => x.id),
    profession_ids: o.professions.slice(0, 2).map((x) => x.id),
    tag_ids: [o.tags[0].id],
    thumbnail_media_id: thumb.id,
    media_ids: [pdf.id],
    is_featured: 1,
  };
  await call("contents", "POST", body, 422);
  await call("content-sources/" + source, "PATCH", {
    reuse_permission: "permitted",
  });
  await call(
    "contents",
    "POST",
    { ...body, primary_category_id: null, category_ids: [] },
    422,
  );
  await call(
    "contents",
    "POST",
    { ...body, interest_weights: { 1: 1.1 } },
    400,
  );
  const { id } = await call("contents", "POST", body, 201);
  const item = "contents/" + id,
    pub = "public/contents/" + key;
  const row = await call(item);
  assert.equal(row.interest_ids.length, 2);
  assert.equal(row.profession_ids.length, 2);
  assert.equal(row.content, "<p>" + key + "</p>");
  assert.equal(row.canonical_url, "https://example.invalid/" + key);
  for (const props of [
    { content: body.content },
    { external_id: key },
    { canonical_url: body.canonical_url },
  ])
    await call(
      "contents",
      "POST",
      {
        ...body,
        title: key + "2",
        slug: key + "2",
        content: "other " + key,
        external_id: null,
        canonical_url: "",
        ...props,
      },
      409,
    );
  assert.equal((await call("contents?q=" + key + "&size=1")).total, 1);
  await call(pub, "GET", undefined, 404);
  await call("media/" + pdf.id, "DELETE", undefined, 409);
  await call("content-sources/" + source, "DELETE", undefined, 409);
  await call(item + "/publish", "POST", {}, 403, limited);
  await call(item, "PATCH", { title: key + " revised" });
  const revs = await call(item + "/revisions");
  await call(item + "/revisions/" + revs.at(-1).id + "/restore", "POST");
  assert.equal((await call(item)).title, key);
  await call(item + "/submit-review", "POST");
  await call(item + "/reject", "POST", {}, 422);
  await call(item + "/reject", "POST", { remark: "Please revise" });
  await call(item, "PATCH", { excerpt: key });
  await call(item + "/submit-review", "POST");
  await call(item + "/approve", "POST");
  await call(item + "/schedule", "POST", {
    scheduled_at: new Date(Date.now() + 60000).toISOString(),
  });
  await call(item + "/cancel-schedule", "POST");
  await call(item + "/schedule", "POST", {
    scheduled_at: new Date(Date.now() + 60000).toISOString(),
  });
  await call(pub, "GET", undefined, 404);
  await q(
    "UPDATE tbl_contents SET scheduled_at=UTC_TIMESTAMP()-INTERVAL 1 SECOND WHERE id=?",
    id,
  );
  execFileSync(
    process.execPath,
    [
      "-e",
      "const {publishDue}=require('./dist/services/editorial');Promise.all([publishDue(),publishDue()]).then(()=>require('./dist/services/health').pool.end())",
    ],
    { cwd: "backend" },
  );
  assert.equal(
    (await call(item + "/status-history")).filter(
      (r) => r.new_status === "published",
    ).length,
    1,
  );
  await call(pub, "GET", undefined, 404);
  await call(item + "/archive", "POST");
  await call(item + "/restore", "POST");
  await call(item, "PATCH", { visibility: "public" });
  await call(item + "/publish", "POST");
  assert(!(await call(pub)).created_by);
  assert.equal((await call("public/contents/featured?q=" + key)).total, 1);
  assert.equal((await client.get(base + media)).status(), 200);
  await call(item + "/revisions/" + revs[0].id + "/restore", "POST", {}, 409);
  await call("content-sources/" + source, "PATCH", {
    reuse_permission: "restricted",
  });
  await call(pub, "GET", undefined, 404);
  await call(item + "/archive", "POST");
  await call(item, "DELETE");
  await call(pub, "GET", undefined, 404);
  await call("dashboard");
  console.log("CMS API checks", count);
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({
    viewport: { width: 1366, height: 820 },
  });
  page.setDefaultTimeout(100000);
  page.on("pageerror", (e) => console.log(e.message.slice(0, 150)));
  await page.goto(origin + "/contents/create", {
    waitUntil: "domcontentloaded",
  });
  await page.waitForURL("**/login");
  await page.locator("[name=email]").fill(email);
  await page.locator("[name=password]").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/dashboard");
  await page.getByText("Service status").waitFor();
  await page.locator('aside a[href="/contents/create"]').click();
  await page.locator(".tiptap").waitFor();
  await page.locator("input[name=title]").fill(key + " browser");
  await page.locator(".tiptap").fill(key + " browser body");
  for (const width of [1366, 390]) {
    await page.setViewportSize({ width, height: 820 });
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "Overflow at " + width,
    );
  }
  await page.getByText("Save draft", { exact: true }).click();
  await page.waitForURL(/contents\/\d+$/);
  await page.getByText("Status history").waitFor();
  for (const dest of [
    "contents",
    "contents/drafts",
    "media",
    "content-sources",
    "roles",
    "masters/categories",
  ]) {
    await page.goto(origin + "/" + dest, { waitUntil: "domcontentloaded" });
    await page.locator("table").first().waitFor();
    if (dest === "media") {
      await page.getByText("Preview PDF", { exact: true }).first().click();
      await page.waitForFunction(
        () => document.querySelector("canvas")?.width > 300,
      );
      await page.keyboard.press("Escape");
    }
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      dest,
    );
  }
  await page.locator("summary").click();
  await page.getByText("Log out").click();
  await page.waitForURL("**/login");
  console.log("Browser passed");
} finally {
  await browser?.close();
  if (admins.length) {
    for (const { id } of await q(
      "SELECT id FROM tbl_contents WHERE created_by=? AND slug LIKE ?",
      admins[0],
      key + "%",
    )) {
      for (const table of [
        "status_history",
        "revisions",
        "media",
        "categories",
        "subcategories",
        "interests",
        "professions",
        "tags",
      ])
        await q("DELETE FROM tbl_content_" + table + " WHERE content_id=?", id);
      await q("DELETE FROM tbl_contents WHERE id=?", id);
    }
    await q(
      "DELETE FROM tbl_content_sources WHERE created_by=? AND slug=?",
      admins[0],
      key,
    );
    for (const f of await q(
      "SELECT id,filename FROM tbl_media_library WHERE uploaded_by=? AND original_filename LIKE ?",
      admins[0],
      key + "%",
    )) {
      await q("DELETE FROM tbl_media_library WHERE id=?", f.id);
      if (/^[a-f0-9-]{36}\.(pdf|webp)$/.test(f.filename))
        unlinkSync(
          path.resolve(
            "backend",
            env.CMS_UPLOAD_DIR || "../uploads/cms",
            f.filename,
          ),
        );
    }
  }
  for (const id of admins) {
    await q("DELETE FROM tbl_admin_roles WHERE admin_id=?", id);
    await q("DELETE FROM tbl_refresh_tokens WHERE admin_id=?", id);
    await q("DELETE FROM tbl_admins WHERE id=?", id);
  }
  if (role) {
    await q("DELETE FROM tbl_role_permissions WHERE role_id=?", role);
    await q("DELETE FROM tbl_roles WHERE id=?", role);
  }
  await db.end();
}
