// One interrupted local Chrome run. Refuse unrelated accounts, roles and records.
import mysql from "mysql2/promise";
import { parse } from "dotenv";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const env = parse(readFileSync("backend/.env"));
assert.equal(env.NODE_ENV, "development");
assert.equal(env.DB_NAME, "content_recommendation_db");
assert.equal(env.DB_PORT, "3306");
assert(["localhost", "127.0.0.1"].includes(env.DB_HOST));
const key = "qad3d0a4293433";
const db = await mysql
  .createConnection({
    host: env.DB_HOST,
    port: 3306,
    database: env.DB_NAME,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    connectTimeout: 5000,
  })
  .catch(() => null);
if (!db) {
  console.error("Local MariaDB unavailable. No cleanup performed.");
  process.exit(1);
}
assert.equal(env.DB_USER,'crs_runtime')
assert.equal(env.CMS_RECOVERED_CATEGORIES,'1')
const selected=(await db.query('SELECT DATABASE() db,@@port port,CURRENT_USER() actor'))[0][0]
assert.equal(selected.db,'content_recommendation_db')
assert.equal(selected.port,3306)
assert.equal(selected.actor,'crs_runtime@localhost')
const q = async (s, ...p) => (await db.query(s.replace(/\btbl_/g,'content_recommendation_db.tbl_'), p))[0];
try {
  await db.beginTransaction();
  const email = key + "@example.invalid";
  const accounts = await q(
    "SELECT id,name,email FROM tbl_admins WHERE email IN (?,?) FOR UPDATE",
    email,
    "other" + email,
  );
  const roles = await q(
    "SELECT id FROM tbl_roles WHERE slug=? AND name=? AND is_system=0 FOR UPDATE",
    key,
    key,
  );
  if (!accounts.length && !roles.length) console.log("No matching fixtures.");
  else {
    assert.equal(accounts.length, 2);
    assert.equal(roles.length, 1);
    const role = roles[0].id;
    assert(accounts.every((a) => a.name === key));
    const actor = accounts.find((a) => a.email === email).id;
    const other = accounts.find((a) => a.email === "other" + email).id;
    assert.equal(
      (
        await q(
          "SELECT id FROM tbl_admins WHERE status=1 AND id NOT IN (?,?) AND id IN (SELECT ar.admin_id FROM tbl_admin_roles ar JOIN tbl_roles r ON r.id=ar.role_id WHERE r.slug='super-admin' AND r.is_system=1 AND r.status=1)",
          actor,
          other,
        )
      ).length > 0,
      true,
    );
    assert.deepEqual(
      (
        await q("SELECT admin_id FROM tbl_admin_roles WHERE role_id=?", role)
      ).map((r) => r.admin_id),
      [other],
    );
    const records = await q(
      "SELECT id,slug,created_by FROM tbl_contents WHERE created_by IN (?,?) FOR UPDATE",
      actor,
      other,
    );
    assert(
      records.every(
        (r) =>
          r.created_by === actor && [key, key + "-browser"].includes(r.slug),
      ),
    );
    const files = await q(
      "SELECT id,filename,original_filename FROM tbl_media_library WHERE uploaded_by IN (?,?) FOR UPDATE",
      actor,
      other,
    );
    assert(
      files.every(
        (f) =>
          [key + ".png", key + ".pdf"].includes(f.original_filename) &&
          [
            "2a502704-063f-4c4d-80a6-4f85df1bcb41.webp",
            "7826c5f5-bd7e-4697-a5a6-76b421c04954.pdf",
          ].includes(f.filename),
      ),
    );
    console.log(
      "Matched temporary records",
      accounts.length,
      records.length,
      files.length,
    );
    assert.equal(actor,14)
    assert.equal(other,15)
    const permanent=await q("SELECT a.id FROM tbl_admins a JOIN tbl_admin_roles ar ON ar.admin_id=a.id JOIN tbl_roles r ON r.id=ar.role_id WHERE a.id=5 AND a.status=1 AND r.slug='super-admin' AND r.status=1 AND r.is_system=1 FOR UPDATE")
    assert.equal(permanent.length,1)
    assert.equal(records.length,2)
    assert.equal(files.length,2)
    for(const t of ['categories','subcategories'])assert.equal((await q('SELECT id FROM tbl_'+t+' WHERE created_by IN (14,15) OR updated_by IN (14,15) FOR UPDATE')).length,0)
    const snapshot={}
    for(const [table,where] of Object.entries({
      admins:'id IN (14,15)',admin_roles:'admin_id IN (14,15)',refresh_tokens:'admin_id IN (14,15)',audit_logs:'admin_id IN (14,15)',roles:'id='+role,role_permissions:'role_id='+role,contents:'created_by IN (14,15) OR reviewed_by IN (14,15) OR updated_by IN (14,15)',media_library:'uploaded_by IN (14,15)',content_sources:'created_by IN (14,15)',
      ...Object.fromEntries(['status_history','revisions','media','categories_recovered','subcategories','interests','professions','tags'].map(s=>['content_'+s,'content_id IN ('+records.map(r=>r.id).join(',')+')']))
    })){
      snapshot[table]=await q('SELECT * FROM tbl_'+table+' WHERE '+where+' FOR UPDATE')
      console.log(table,snapshot[table].length)
    }
    assert.equal(snapshot.contents.length,2)
    assert(snapshot.content_revisions.every(r=>[14,15].includes(r.created_by)))
    assert(snapshot.content_status_history.every(r=>[14,15].includes(r.changed_by)||(r.id===9&&r.content_id===1&&r.changed_by===null&&r.previous_status==="scheduled"&&r.new_status==="published"&&r.remark==="Automatic publication")))
    assert.equal((await q('SELECT id FROM tbl_content_revisions WHERE created_by IN (14,15) FOR UPDATE')).length,snapshot.content_revisions.length)
    assert.equal((await q('SELECT id FROM tbl_content_status_history WHERE changed_by IN (14,15) FOR UPDATE')).length,snapshot.content_status_history.filter(r=>r.changed_by!==null).length)
    assert(snapshot.content_sources.every(r=>r.slug===key&&r.created_by===14))
    const {writeFileSync}=await import('node:fs')
    const {createHash}=await import('node:crypto')
    const raw=JSON.stringify(snapshot)
    const digest=createHash('sha256').update(raw).digest('hex')
    const file=process.env.LOCALAPPDATA+'/ContentRecommendationBackups/fixtures-'+digest+'.json'
    if(!process.argv.includes('--apply')){
      if(!(await import('node:fs')).existsSync(file))writeFileSync(file,raw,{flag:'wx',mode:0o600})
      console.log('Verified fixture snapshot',digest)
    }
    assert.equal(readFileSync(file,'utf8'),raw)
    if (process.argv.includes("--apply")) {
      assert.equal(process.argv.at(-1),digest)
      for (const { id } of records) {
        for (const suffix of [
          "status_history",
          "revisions",
          "media",
          env.CMS_RECOVERED_CATEGORIES === "1"
            ? "categories_recovered"
            : "categories",
          "subcategories",
          "interests",
          "professions",
          "tags",
        ])
          await q(
            "DELETE FROM tbl_content_" + suffix + " WHERE content_id=?",
            id,
          );
        await q(
          "DELETE FROM tbl_contents WHERE id=? AND created_by=?",
          id,
          actor,
        );
      }
      for (const f of files)
        await q(
          "DELETE FROM tbl_media_library WHERE id=? AND uploaded_by=?",
          f.id,
          actor,
        );
      await q(
        "DELETE FROM tbl_content_sources WHERE created_by=? AND slug=?",
        actor,
        key,
      );
      await q("DELETE FROM tbl_role_permissions WHERE role_id=?", role);
      for (const a of accounts) {
        await q("DELETE FROM tbl_refresh_tokens WHERE admin_id=?", a.id);
        await q("DELETE FROM tbl_admin_roles WHERE admin_id=?", a.id);
        await q("DELETE FROM tbl_admins WHERE id=? AND email=?", a.id, a.email);
      }
      await q("DELETE FROM tbl_roles WHERE id=? AND slug=?", role, key);
      assert.equal((await q("SELECT id FROM tbl_admins WHERE id IN (5,14,15) ORDER BY id")).map(x=>x.id).join(','),'5')
      await db.commit();
      console.log("Fixture cleanup committed. Audit history retained.");
    } else
      console.log(
        "Dry run. Pass --apply to remove the verified database fixtures.",
      );
  }
} finally {
  await db.rollback();
  await db.end();
}
