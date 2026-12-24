import { enterQA, root } from "./qa-guard.mjs";
import { chromium, request } from "playwright";
import fs from "node:fs";
import { parse } from "dotenv";
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import mysql from "mysql2/promise";
import assert from "node:assert/strict";
import sharp from "sharp";
import { PDFDocument } from "pdf-lib";
await enterQA();
const env = parse(fs.readFileSync("backend/.env"));
const db = await mysql.createConnection({
  host: "127.0.0.1",
  port: 13306,
  database: env.DB_NAME,
  user: env.DB_USER,
  password: env.DB_PASSWORD,
});
const q = async (s, ...p) => (await db.query(s, p))[0];
assert.equal(
  (await q("SELECT DATABASE() d"))[0].d,
  "content_recommendation_db",
);
const key = "qa6" + randomBytes(6).toString("hex"),
  password = randomBytes(20).toString("hex"),
  email = key + "@example.invalid";
const origin = "http://localhost:13000",
  base = "http://localhost:15000/api/v1/";
const admin = await request.newContext({
  extraHTTPHeaders: { Origin: env.ADMIN_URL, "X-Admin-Request": "1" },
});
const client = await request.newContext({
  extraHTTPHeaders: { Origin: origin, "X-Reader-Request": "1" },
});
let count = 0,
  browser,
  actor;
const call = async (context, path, method = "GET", data, status = 200) => {
  const res = await context.fetch(
    base + (context === admin ? "admin/" : "reader/") + path,
    { method, data },
  );
  const result = await res.json();
  assert.equal(
    res.status(),
    status,
    method + " " + path + " " + res.status() + " " + (result.error || ""),
  );
  count++;
  return result.data;
};
const read = (...args) => call(client, ...args),
  manage = (...args) => call(admin, ...args);
const dir = root + "docs/screenshots/phase-6/";
fs.mkdirSync(dir, { recursive: true });
try {
  actor = (
    await q(
      "INSERT INTO tbl_admins(name,email,password) VALUES(?,?,?)",
      key,
      email,
      await bcrypt.hash(password, 12),
    )
  ).insertId;
  assert.notEqual(actor, 5);
  await q(
    "INSERT INTO tbl_admin_roles(admin_id,role_id) SELECT ?,id FROM tbl_roles WHERE slug='super-admin' AND is_system=1",
    actor,
  );
  await manage("auth/login", "POST", { email, password });
  const o = await manage("contents/options"),
    taxonomy = await read("taxonomy");
  const seed = "fieldnote-qa6";
  let [source] = await q(
    "SELECT id FROM tbl_content_sources WHERE slug=? AND name='Fieldnote Studio (QA)'",
    seed,
  );
  if (!source)
    source = await manage(
      "content-sources",
      "POST",
      {
        name: "Fieldnote Studio (QA)",
        slug: seed,
        source_type: "manual",
        reuse_permission: "permitted",
        attribution_text: "Original isolated demonstration",
      },
      201,
    );
  const graphic = await sharp(
    Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="418" viewBox="0 0 1200 418">
 <defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#a4d8cc"/><stop offset="1" stop-color="#fbdfac"/></linearGradient><linearGradient id="sea" x2="0" y2="1"><stop stop-color="#9cd8c9"/><stop offset="1" stop-color="#397f80"/></linearGradient></defs>
 <path fill="url(#sky)" d="M0 0h1200v418H0z"/><circle cx="824" cy="134" r="91" fill="#fff0bf"/>
 <path fill="#f9eccb" d="M0 140l166-10 40-15 126 17 307 8zM1200 60l-128-6-42-9-54 9-127 6z"/>
 <path fill="#70a59c" d="M0 83l125 31 70-28 120 42 73-8 164 54 39-8 112 37 164-35 90-48 51 18 110-46 82 17v147H0Z"/>
 <path fill="#357878" d="M0 118l120 47 69-16 90 34 59-5 95 35 200 35 212-34 150-42 56 9 149-64v166H0Z"/>
 <path fill="url(#sea)" d="M0 236h1200v182H0z"/>
 ${Array.from({ length: 48 }, (_, i) => '<path stroke="#fff1c4" stroke-width="' + ((i % 4) + 1) + '" opacity=".67" d="M' + (768 + Math.sin(i * 3) * 82) + " " + (239 + i * 3.8) + "h" + (24 + (i % 8) * 11) + '"/>').join("")}
 <path fill="#124b50" d="M0 182Q203 196 291 245L490 287 0 303Z M1200 181L938 267 1200 310Z"/>
 <path fill="#10373b" d="M0 231L326 305 603 418H0ZM1200 267L1005 335 830 418H1200Z"/>
 ${Array.from({ length: 65 }, (_, i) => {
   const x = i < 40 ? i * 11 : 1190 - (i - 40) * 12,
     y = i < 40 ? 225 + x * 0.36 : 270 + (1200 - x) * 0.4,
     h = (22 + Math.abs(Math.cos(i * 7)) * 104) * (i < 40 ? 1 - i / 55 : 1);
   return (
     '<path fill="#10373b" d="M' +
     x +
     " " +
     (y - h) +
     "l-" +
     h * 0.21 +
     " " +
     h +
     "h" +
     h * 0.42 +
     'Z"/>'
   );
 }).join("")}
 <path d="M731 319h95l-20 10h-64Z" fill="#10373b"/><path d="M778 315V191l-43 124Z" fill="#fff6db"/><path d="M783 315v-97l35 97Z" fill="#e87654"/>
 <g stroke="#174842" fill="none" stroke-width="3"><path d="M591 75q14-4 21 8 8-12 20-12M640 98q10-1 14 6 6-9 14-8M556 100q6-1 12 5 6-7 11-8"/></g></svg>`),
  )
    .png()
    .toBuffer();
  const doc = await PDFDocument.create();
  doc
    .addPage()
    .drawText("Synthetic field notes | Design review checklist", {
      x: 40,
      y: 730,
      size: 18,
    });
  const fixtures = [
    [
      4,
      "How a route planner finds the quietest path through a city",
      "The fastest route is easy to measure. A quieter walk needs a different map, built from tree cover, crossings and the changing rhythm of traffic.",
      "image",
    ],
    [
      5,
      "What makes a good loading state?",
      "A short experiment in perceived speed, stable layouts and the moment a skeleton screen stops being useful.",
      "text",
    ],
    [
      9,
      "Building a color palette from one photograph",
      "Start with the shadows. Then choose one accent that survives both light and dark backgrounds.",
      "article",
    ],
    [
      1,
      "A checklist for reviewing your monthly budget",
      "Separate recurring commitments from one-off purchases before comparing months.",
      "document",
    ],
    [
      4,
      "A visual introduction to motion and timing",
      "Notice how a pause between two movements changes the rhythm of an animated scene.",
      "video",
    ],
    [
      7,
      "A practical guide to planning accessible events",
      "Walk the route from the entrance to the last seat before finalizing the floor plan.",
    ],
    [
      3,
      "A clearer brief for your next campaign",
      "Write down the decision you want your reader to make.",
    ],
    [
      6,
      "The questions to ask before a product launch",
      "Talk to a small group of readers about their current process.",
    ],
    [
      2,
      "Designing a narrative for short video",
      "Pair one idea with one memorable visual.",
    ],
    [
      11,
      "How to make better study notes",
      "Use a short question as a heading and answer it in your own words.",
    ],
    [
      10,
      "A closer look at the checkout page",
      "Show shipping and returns before the last step.",
    ],
    [
      13,
      "A slow weekend by the water",
      "Plan a route with time to stop and look around.",
    ],
  ];
  let assets;
  for (const [i, [cat, title, excerpt, kind]] of Array.from(
    fixtures.entries(),
  ).reverse()) {
    const slug = seed + "-" + i;
    if (
      (
        await q(
          "SELECT id FROM tbl_contents WHERE slug=? AND source_id=?",
          slug,
          source.id,
        )
      ).length
    )
      continue;
    if (!assets)
      assets = (
        await manage(
          "media/upload",
          "POST",
          {
            files: [
              {
                name: "lake.png",
                data: "data:image/png;base64," + graphic.toString("base64"),
              },
              {
                name: "review.pdf",
                data:
                  "data:application/pdf;base64," +
                  Buffer.from(await doc.save()).toString("base64"),
              },
            ],
          },
          201,
        )
      ).items;
    const sub = o.subcategories.find((x) => x.category_id === cat);
    const body = {
      title,
      slug,
      excerpt,
      source_id: source.id,
      language_id: o.languages[0].id,
      author_name: "Fieldnote Studio · QA",
      content_type_id: o.content_types.find(
        (t) =>
          t.slug ===
          (kind === "video"
            ? "video"
            : kind === "text"
              ? "educational-post"
              : "article"),
      ).id,
      content_format: kind === "document" || kind === "video" ? kind : "text",
      content:
        excerpt +
        "\n\n" +
        title +
        "\n\nThis original example is for the isolated Fieldnote reading experience.",
      category_ids: [cat],
      primary_category_id: cat,
      subcategory_ids: sub ? [sub.id] : [],
      interest_ids: cat === 4 ? [6] : [],
      profession_ids: [],
      visibility: "public",
      ...(["image", "video"].includes(kind)
        ? { thumbnail_media_id: assets[0].id }
        : {}),
      ...(kind === "document" ? { media_ids: [assets[1].id] } : {}),
      ...(kind === "video"
        ? {
            metadata: {
              provider: "Blender Studio",
              video_url: "https://www.youtube.com/watch?v=aqz-KE-bpKQ",
              duration: 596,
            },
          }
        : {}),
    };
    const { id } = await manage("contents", "POST", body, 201);
    for (const action of ["submit-review", "approve", "publish"])
      await manage("contents/" + id + "/" + action, "POST");
  }
  console.log("CMS fixture publication verified");
  const anon = await request.newContext();
  assert.equal(
    (await anon.post(base + "reader/register", { data: {} })).status(),
    403,
  );
  await read("feed?view=saved", "GET", undefined, 401);
  await read("login", "POST", { email, password }, 401);
  await read("register", "POST", { name: "QA", email, password: "tiny" }, 400);
  const profile = { name: "Avery Chen", email: "reader-" + email, password };
  await read("register", "POST", profile, 201);
  await read("register", "POST", profile, 409);
  const me = await read("me");
  assert(!me.password_hash && !me.onboarded);
  await read(
    "preferences",
    "PUT",
    { profession_id: 999999, interest_ids: [], personalized: true },
    422,
  );
  await read("preferences", "PUT", {
    profession_id: taxonomy.professions[0].id,
    interest_ids: [6],
    personalized: true,
  });
  const feed = await read("feed");
  assert(feed.personalized && feed.items[0].relevance >= 4);
  const first = feed.items.find((x) => x.slug === seed + "-0");
  assert(first);
  const { id } = first;
  assert(feed.next);
  const more = await read("feed?cursor=" + feed.next);
  assert(
    more.items.length &&
      !more.items.some((r) => feed.items.some((x) => x.id === r.id)),
  );
  await read("feed?view=latest&cursor=" + feed.next, "GET", undefined, 409);
  assert.equal((await read("feed?view=search&q=quietest")).items[0].id, id);
  for (const path of [
    "likes/" + id,
    "saves/" + id,
    "follows/4",
    "topic_follows/" + first.topics[0].subcategory_id,
  ])
    for (let i = 0; i < 2; i++) await read(path, "PUT");
  assert.equal((await read("feed?view=saved")).items.length, 1);
  assert.equal(
    (await read("feed?view=following")).items[0].categories[0].category_id,
    4,
  );
  assert.equal((await read("feed?view=popular")).items[0].id, id);
  for (const n of [1, 2, 3, 4]) {
    const card = await read("posts/" + seed + "-" + n);
    if (n === 3) assert(card.files.some((f) => f.file_type === "pdf"));
    if (n === 4) assert(card.metadata.video_url);
  }
  assert.equal((await read("posts/" + first.slug)).liked, 1);
  assert.equal((await anon.get(base + "reader/feed?view=saved")).status(), 401);
  const [privateRow] = await q(
    "SELECT id,slug FROM tbl_contents WHERE status='draft' LIMIT 1",
  );
  if (privateRow) {
    await read("posts/" + privateRow.slug, "GET", undefined, 404);
    await read("likes/" + privateRow.id, "PUT", undefined, 404);
  }
  await read("profile", "PATCH", {
    name: profile.name,
    bio: "Reading about design and technology.",
    theme: "light",
  });
  const previous = await client.storageState();
  const old = await request.newContext({ storageState: previous });
  const changed = randomBytes(20).toString("hex");
  await read("password", "POST", { current: password, password: changed });
  assert.equal((await (await old.get(base + "reader/me")).json()).data, null);
  await read("logout", "POST", {});
  assert.equal(await read("me"), null);
  await read("login", "POST", { email: profile.email, password: changed });
  console.log(
    "Registration, preference ranking, search, cursor, follow, like, save, privacy and session tests passed",
    count,
  );
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const errors = [];
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
    storageState: await client.storageState(),
  });
  page.setDefaultTimeout(45000);
  page.on("pageerror", (e) => errors.push(e.message));
  const shot = async (name) => {
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(350);
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      "overflow " + name,
    );
    await page.screenshot({
      path: dir + name + ".png",
      animations: "disabled",
    });
  };
  await page.goto(origin + "/for-you");
  await page.locator("article h2").first().waitFor();
  await page
    .locator("article img")
    .first()
    .evaluate((img) => img.decode());
  await shot("desktop-feed");
  await page.getByRole("button", { name: "Load more" }).click();
  await page.waitForFunction(
    () => document.querySelectorAll("article").length > 10,
  );
  await page.locator("article h2 a").first().click();
  await page.locator(".reader").waitFor();
  await shot("desktop-post");
  await page.getByText("Back to feed").click();
  await page.locator("article h2").first().waitFor();
  for (const p of [
    "popular",
    "latest",
    "following",
    "category/4",
    "topic/" + first.topics[0].subcategory_id,
    "search?q=quietest",
    "saved",
  ]) {
    await page.goto(origin + "/" + p);
    await page.locator("article").first().waitFor();
  }
  await page.locator("article footer button").last().click();
  await page.locator(".empty").waitFor();
  await page.goto(origin + "/saved");
  await page.locator(".empty").waitFor();
  await page.goto(origin + "/explore");
  await page.locator(".filter").waitFor();
  await shot("desktop-explore");
  await page.goto(origin + "/settings");
  await page.locator("textarea").waitFor();
  await page.getByRole("button", { name: "dark", exact: true }).click();
  await page.getByText("Save profile").click();
  await page.getByText("Profile saved.").waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(origin + "/for-you");
  await page.locator("article").first().waitFor();
  await shot("mobile-dark");
  await page.getByLabel("Toggle theme").click();
  await shot("mobile-feed");
  await page.getByRole("link", { name: "Tune feed" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await shot("mobile-interests");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByText("Save preferences").click();
  await page.locator("article").first().waitFor();
  for (const width of [320, 768, 1024]) {
    await page.setViewportSize({ width, height: 850 });
    await shot("feed-" + width);
  }
  const guest = await browser.newPage({
    viewport: { width: 1280, height: 860 },
  });
  await guest.goto(origin + "/login");
  await guest.locator("form input[name=email]").fill(profile.email);
  await guest.locator("form input[name=password]").fill(changed);
  await guest.locator("form button.primary").click();
  await guest.locator("article").first().waitFor();
  await guest.getByLabel("Account menu").click();
  await guest.getByText("Sign out", { exact: true }).click();
  await guest.getByText("Sign in", { exact: true }).first().waitFor();
  await guest.close();
  const adminPage = await browser.newPage({
    viewport: { width: 1440, height: 940 },
    storageState: await admin.storageState(),
  });
  await adminPage.goto(env.ADMIN_URL + "/readers");
  await adminPage
    .getByText("Registered readers", { exact: false })
    .first()
    .waitFor();
  await adminPage.getByText("Suspend", { exact: true }).first().waitFor();
  await adminPage
    .locator("article input[type=search]")
    .first()
    .fill(profile.email);
  await adminPage.waitForTimeout(700);
  await adminPage.screenshot({ path: dir + "admin-readers.png" });
  await manage("readers/" + me.id + "/status", "PATCH", { active: false });
  assert.equal(await read("me"), null);
  await read("login", "POST", { email: profile.email, password: changed }, 401);
  await anon.dispose();
  await old.dispose();
  assert.deepEqual(errors, []);
  console.log("Reader browser and suspension passed", count, "API responses");
} finally {
  await browser?.close();
  if (actor && actor !== 5) {
    await db.beginTransaction();
    const rows = await q(
      "SELECT * FROM content_recommendation_db.tbl_admins WHERE id=? AND name=? AND email=? FOR UPDATE",
      actor,
      key,
      email,
    );
    if (rows.length === 1) {
      const backup = {
        admin: rows,
        roles: await q("SELECT * FROM tbl_admin_roles WHERE admin_id=?", actor),
        sessions: await q(
          "SELECT * FROM tbl_refresh_tokens WHERE admin_id=?",
          actor,
        ),
      };
      fs.writeFileSync("qa6-" + key + ".json", JSON.stringify(backup), {
        flag: "wx",
      });
      await q(
        "DELETE FROM content_recommendation_db.tbl_refresh_tokens WHERE admin_id=?",
        actor,
      );
      await q(
        "DELETE FROM content_recommendation_db.tbl_admin_roles WHERE admin_id=?",
        actor,
      );
      await q(
        "DELETE FROM content_recommendation_db.tbl_admins WHERE id=? AND email=?",
        actor,
        email,
      );
    }
    await db.commit();
  }
  await db.end();
  await admin.dispose();
  await client.dispose();
}
