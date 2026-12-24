import { chromium, request } from "playwright";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { parse } from "dotenv";
import { readFileSync, unlinkSync } from "node:fs";
import mysql from "mysql2/promise";
import sharp from "sharp";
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
  file,
  count = 0;
const admins = [],
  rows = {},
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
    { method, data },
  );
  assert.equal(r.status(), status, method + " " + path + " got " + r.status());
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
  for (const op of ["migrate", "taxonomy"])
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
  await call("categories", "GET", undefined, 200, limited);
  await call("categories", "POST", {}, 403, limited);
  await call("professions", "GET", undefined, 403, limited);
  assert.equal(
    (await call("auth/me")).modules.filter((x) =>
      x.route?.startsWith("/masters/"),
    ).length,
    9,
  );
  for (const area of resources) {
    const data =
      area === "languages"
        ? {
            name: key,
            language_code: "zz-" + key.slice(2, 9),
            native_name: key,
            direction: "rtl",
          }
        : { name: key, slug: key };
    if (area === "subcategories") data.category_id = rows.categories;
    const { id } = await call(area, "POST", data, 201);
    rows[area] = id;
    await call(area, "POST", data, 409);
    assert.equal((await call(area + "/" + id)).name, key);
    await call(area + "/" + id, "PATCH", { name: key + " edit" });
    await call(area + "/" + id + "/status", "PATCH", { status: 0 });
    const page = await call(area + "?q=" + key + "&status=0&size=1");
    assert.equal(page.total, 1);
    assert.equal(page.items[0].id, id);
    await call(area + "/" + id + "/status", "PATCH", { status: 1 });
    console.log("Verified", area);
  }
  await call("tags", "POST", { name: key, slug: "not valid" }, 400);
  const cat = "categories/" + rows.categories;
  const sub = "subcategories/" + rows.subcategories;
  await call(cat, "DELETE", undefined, 409);
  await call(sub, "PATCH", { category_id: 2147483647 }, 409);
  await call(cat, "PATCH", { image: "data:image/png;base64,YWJj" }, 422);
  await call(cat, "PATCH", { image: "../../outside" }, 422);
  await call(
    cat,
    "PATCH",
    {
      image:
        "data:image/png;base64," + Buffer.alloc(2097153).toString("base64"),
    },
    422,
  );
  const png = await sharp({
    create: { width: 12, height: 12, channels: 3, background: "blue" },
  })
    .png()
    .toBuffer();
  await call(cat, "PATCH", {
    image: "data:image/png;base64," + png.toString("base64"),
  });
  file = (await call(cat)).image;
  assert.match(file, /^[a-f0-9-]{36}\.webp$/);
  assert.equal(
    (await client.get(base + "public/images/" + file)).status(),
    200,
  );
  const children = "public/" + cat + "/subcategories";
  assert.equal((await call(children)).total, 1);
  await call("categories/bulk-status", "PATCH", {
    ids: [rows.categories],
    status: 0,
  });
  assert.equal((await call(children)).total, 0);
  assert.equal((await call("public/categories?q=" + key)).total, 0);
  await call(cat + "/status", "PATCH", { status: 1 });
  await call(sub + "/status", "PATCH", { status: 0 });
  assert.equal((await call(children)).total, 0);
  await call(sub + "/status", "PATCH", { status: 1 });
  for (const area of [
    "categories",
    "professions",
    "interests",
    "languages",
    "content-types",
  ]) {
    const { items } = await call("public/" + area + "?q=" + key);
    assert.equal(items.length, 1);
    assert(!("created_by" in items[0]));
  }
  for (const [from, to] of [
    ["professions", "interests"],
    ["interests", "categories"],
    ["interests", "subcategories"],
  ]) {
    const url = from + "/" + rows[from] + "/" + to;
    const entry = { id: rows[to], relevance_weight: 0.72, status: 1 };
    const put = (mappings, status = 200) =>
      call(url, "PUT", { mappings }, status);
    await put([entry]);
    await put([entry, entry], 409);
    await put([{ ...entry, relevance_weight: 1.1 }], 400);
    await put(
      [
        { ...entry, status: 0 },
        { ...entry, id: 2147483647 },
      ],
      409,
    );
    assert.deepEqual(await call(url), [entry]);
    await call(to + "/" + entry.id, "DELETE", undefined, 409);
    await call(to + "/" + entry.id + "/status", "PATCH", { status: 0 });
    await put([]);
    assert.equal((await call(url)).length, 1);
    await call(to + "/" + entry.id + "/status", "PATCH", { status: 1 });
    await put([{ ...entry, status: 0 }]);
    assert.equal((await call(url))[0].status, 0);
    await put([]);
    assert.equal((await call(url)).length, 0);
    console.log("Verified mapping", to);
  }
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({
    viewport: { width: 1366, height: 820 },
  });
  page.setDefaultTimeout(100000);
  page.on("pageerror", (e) => console.log(e.message.slice(0, 180)));
  await page.goto(origin + "/masters/categories");
  await page.waitForURL("**/login");
  await page.locator("[name=email]").fill(email);
  await page.locator("[name=password]").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/dashboard");
  await page.getByText("Service status").waitFor();
  await page.locator('aside a[href="/masters/categories"]').click();
  await page.locator("tbody tr").first().waitFor();
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.locator("dialog input[name=name]").fill("Hello Category");
  assert.equal(
    await page.locator("dialog input[name=slug]").inputValue(),
    "hello-category",
  );
  await page.keyboard.press("Escape");
  for (const width of [1366, 390]) {
    await page.setViewportSize({ width, height: 820 });
    for (const resource of [
      ...resources,
      "mapping/profession-interests",
      "mapping/interest-categories",
    ]) {
      if (width === 390) await page.getByLabel("Toggle sidebar").click();
      await page
        .locator(
          (width === 390 ? "dialog " : "") +
            'aside a[href="/masters/' +
            resource +
            '"]',
        )
        .click();
      await page.waitForURL("**/masters/" + resource);
      if (resource.startsWith("mapping")) {
        await page
          .locator(".workspace select")
          .first()
          .selectOption(
            String(
              rows[
                resource.includes("profession") ? "professions" : "interests"
              ],
            ),
          );
        await page.locator(".mapping input").first().waitFor();
        if (width === 390 && resource.includes("profession")) {
          await page
            .locator(".mapping label")
            .filter({ hasText: key })
            .locator("input")
            .check();
          await page.getByRole("button", { name: "Save mappings" }).click();
          await page.getByText("Mappings saved").waitFor();
          await call("professions/" + rows.professions + "/interests", "PUT", {
            mappings: [],
          });
        }
      } else await page.locator("tbody tr").first().waitFor();
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        resource,
      );
    }
    console.log("All nine browser routes", width);
  }
  await page.locator("summary").click();
  await page.getByText("Log out").click();
  await page.waitForURL("**/login");
  for (const area of [...resources].reverse())
    await call(area + "/" + rows[area], "DELETE");
  await call("auth/logout", "POST");
  await call("auth/me", "GET", undefined, 401);
  console.log("HTTP assertions", count);
} finally {
  await browser?.close();
  if (rows.professions)
    await q(
      "DELETE FROM tbl_profession_interests WHERE profession_id=?",
      rows.professions,
    );
  if (rows.interests)
    for (const x of ["categories", "subcategories"])
      await q(
        "DELETE FROM tbl_interest_" + x + " WHERE interest_id=?",
        rows.interests,
      );
  for (const area of [...resources].reverse())
    if (rows[area])
      await q("DELETE FROM " + table(area) + " WHERE id=?", rows[area]);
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
  if (file && /^[a-f0-9-]{36}\.webp$/.test(file))
    unlinkSync("uploads/taxonomy/" + file);
}
