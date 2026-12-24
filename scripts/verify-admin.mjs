import { chromium, request } from "playwright";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { parse } from "dotenv";
import { readFileSync } from "node:fs";
import mysql from "mysql2/promise";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { enterQA } from "./qa-guard.mjs";
await enterQA();
const env = parse(readFileSync("backend/.env")),
  m = parse(readFileSync("database/.env"));
const db = await mysql.createConnection({
  host: env.DB_HOST,
  port: +env.DB_PORT,
  user: m.MIGRATION_USER,
  password: m.MIGRATION_PASSWORD,
  database: "content_recommendation_db",
});
const q = async (s, ...p) => (await db.query(s, p))[0];
const key = "qa" + randomBytes(6).toString("hex"),
  email = key + "@example.invalid",
  password = randomBytes(24).toString("hex"),
  second = "other" + email;
const seed = (cmd) =>
  execFileSync(process.execPath, ["scripts/db.mjs", cmd], {
    env: {
      ...process.env,
      SUPER_ADMIN_EMAIL: email,
      SUPER_ADMIN_NAME: "Integration Test",
      SUPER_ADMIN_PASSWORD: password,
    },
  });
const origin = env.ADMIN_URL,
  base = "http://localhost:" + env.PORT + "/api/v1/admin/";
const headers = { Origin: origin, "X-Admin-Request": "1" };
let client = await request.newContext({ extraHTTPHeaders: headers });
let browser;
async function call(path, method = "GET", data, status = 200, c = client) {
  const r = await c.fetch(base + path, { method, data });
  assert.equal(r.status(), status, method + " " + path + " got " + r.status());
  console.log(status, method, path);
  return (await r.json()).data;
}
try {
  assert.equal(
    (await q("SELECT id FROM tbl_admins LIMIT 1")).length,
    0,
    "Use a fresh local database for bootstrap tests",
  );
  for (const op of ["migrate", "seed", "super"]) {
    seed(op);
    seed(op);
  }
  const [admin] = await q("SELECT * FROM tbl_admins WHERE email=?", email);
  assert(await bcrypt.compare(password, admin.password));
  const login = (data = { email, password }, status = 200, c = client) =>
    call("auth/login", "POST", data, status, c);
  await call("dashboard", "GET", undefined, 401);
  await login({ email, password }, 403, await request.newContext());
  await login({ email, password: "invalid" }, 401);
  await login();
  const me = await call("auth/me");
  assert(!me.password && me.root);
  const old = await client.storageState();
  assert(old.cookies.every((c) => c.httpOnly));
  const expired = structuredClone(old);
  const ca = expired.cookies.find((x) => x.name === "crs_a");
  ca.value = jwt.sign(
    { uid: me.id, family: jwt.decode(ca.value).family },
    env.JWT_SECRET,
    { expiresIn: -1 },
  );
  await call(
    "auth/me",
    "GET",
    undefined,
    401,
    await request.newContext({ storageState: expired }),
  );
  await call("auth/refresh", "POST");
  assert.notEqual(
    old.cookies.find((c) => c.name === "crs_r").value,
    (await client.storageState()).cookies.find((c) => c.name === "crs_r").value,
  );
  await call(
    "auth/refresh",
    "POST",
    {},
    401,
    await request.newContext({ storageState: old, extraHTTPHeaders: headers }),
  );
  await call("auth/me", "GET", undefined, 401);
  await login();
  await call("admins/" + me.id + "/status", "PATCH", { status: 0 }, 409);
  await call("admins/" + me.id, "PATCH", { roles: [] }, 409);
  await call("admins/" + me.id, "DELETE", {}, 409);
  const { id: r } = await call(
    "roles",
    "POST",
    { name: key, slug: key, status: 1, permissions: [] },
    201,
  );
  const { id: t } = await call(
    "modules",
    "POST",
    {
      name: key,
      slug: key,
      status: 1,
      parent_id: null,
      sort_order: 0,
      icon: "Boxes",
      route: null,
    },
    201,
  );
  await call("modules/" + t, "PATCH", { parent_id: t }, 409);
  await call("modules/" + t, "PATCH", { route: "https://example.org" }, 400);
  await call("modules/" + t, "PATCH", { status: 0 });
  await call("roles/" + r, "PATCH", { name: "QA" });
  const { id: a } = await call(
    "admins",
    "POST",
    { name: key, email: second, password, status: 0, roles: [r] },
    201,
  );
  await login({ email: second, password }, 401);
  await call("admins/" + a + "/status", "PATCH", { status: 1 });
  const limited = await request.newContext({ extraHTTPHeaders: headers });
  await login({ email: second, password }, 200, limited);
  await call("dashboard", "GET", undefined, 403, limited);
  const p = (await call("permissions")).find(
    (x) => x.slug === "dashboard.view",
  );
  await call("roles/" + r + "/permissions", "PUT", { permissions: [p.id] });
  await call("dashboard", "GET", undefined, 200, limited);
  await call("roles/" + r, "DELETE", {}, 409);
  await call("admins/" + a + "/reset-password", "POST", {
    password: password + "x",
  });
  await call("auth/me", "GET", undefined, 401, limited);
  await call("admins/" + a, "DELETE");
  await call("roles/" + r, "DELETE");
  await call("profile", "PATCH", { name: "Test account", mobile: "" });
  await call("system-health");
  assert((await call("audit-logs")).total > 0);
  await call("auth/change-password", "POST", {
    currentPassword: password,
    password: password + "x",
  });
  await call("auth/refresh", "POST", {}, 401);
  await login({ email, password: password + "x" });
  await call("auth/logout", "POST");
  await call("auth/me", "GET", undefined, 401);
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({
    viewport: { width: 1366, height: 820 },
  });
  page.setDefaultTimeout(100000);
  await page.goto(origin + "/roles");
  await page.waitForURL("**/login");
  for (const width of [1366, 390]) {
    await page.setViewportSize({ width, height: 820 });
    await page.getByRole("button", { name: "Sign in" }).waitFor();
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await page.screenshot({ path: "login-" + width + ".png" });
  }
  await page.locator("[name=email]").fill(email);
  await page.locator("[name=password]").fill(password + "x");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/dashboard");
  await page.getByText("Service status").waitFor();
  await page.reload();
  await page.getByText("Service status").waitFor();
  await page.getByLabel("Toggle sidebar").click();
  await page.locator('dialog a[href="/roles"]').click();
  await page.getByText("Create role").click();
  await page.locator("table input").first().check();
  await page.setViewportSize({ width: 1366, height: 820 });
  await page.goto(origin + "/admin-management");
  await page.getByText("Create admin").click();
  await page.locator("dialog input[name=email]").waitFor();
  await page.keyboard.press("Escape");
  await page.locator("summary").click();
  await page.getByText("Log out").click();
  await page.waitForURL("**/login");
  console.log("Browser checks passed");
} finally {
  await browser?.close();
  for (const { id } of await q(
    "SELECT id FROM tbl_admins WHERE email IN (?,?)",
    email,
    second,
  )) {
    await q("DELETE FROM tbl_admin_roles WHERE admin_id=?", id);
    await q("DELETE FROM tbl_refresh_tokens WHERE admin_id=?", id);
    await q("DELETE FROM tbl_admins WHERE id=?", id);
  }
  await q(
    "DELETE rp FROM tbl_role_permissions rp JOIN tbl_roles r ON r.id=rp.role_id WHERE r.slug=?",
    key,
  );
  await q("DELETE FROM tbl_roles WHERE slug=?", key);
  await q(
    "DELETE p FROM tbl_permissions p JOIN tbl_modules m ON p.module_id=m.id WHERE m.slug=?",
    key,
  );
  await q("DELETE FROM tbl_modules WHERE slug=?", key);
  await db.end();
}
