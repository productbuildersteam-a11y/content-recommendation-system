import { qa, root, checkDatabase } from "./qa-guard.mjs";
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { parse } from "dotenv";
import mysql from "mysql2/promise";
import path from "node:path";
process.chdir(qa);
for (const n of ["backend", "database", "scripts", "frontend", "admin"])
  fs.mkdirSync(n, { recursive: true });
const saved = fs.existsSync("database/.env");
if (!saved) throw Error("Preconfigured isolated project account required");
const pw = saved
  ? parse(fs.readFileSync("database/.env")).MIGRATION_PASSWORD
  : "";
await checkDatabase(pw);
if (saved && parse(fs.readFileSync("database/.env")).MIGRATION_USER !== "root")
  throw Error("Unrecognized QA user");
const db = await mysql.createConnection({
  host: "127.0.0.1",
  port: 13306,
  user: "root",
  password: pw,
});
try {
  await db.query(
    fs.readFileSync(path.join(root, "database/schema.sql"), "utf8"),
  );
} finally {
  await db.end();
}
for (const dir of ["admin", "frontend"])
  for (const item of fs.readdirSync(path.join(root, dir)))
    if (/^(app|components|lib|public|src|styles|.*\.(ts|mjs|json))$/.test(item))
      fs.cpSync(path.join(root, dir, item), path.join(dir, item), {
        recursive: true,
      });
const copy = (f) => fs.cpSync(path.join(root, f), f, { recursive: true });
for (const file of [
  "database/migrations",
  "database/seeds",
  "backend/dist",
  "scripts/db.mjs",
])
  copy(file);
for (const [dir, port] of [
  ["admin", 13001],
  ["frontend", 13000],
])
  fs.writeFileSync(
    dir + "/.env",
    "PORT=" + port + "\nNEXT_PUBLIC_API_URL=http://localhost:15000/api/v1",
  );
if (!fs.existsSync("backend/.env"))
  throw Error("Preconfigured QA backend required");
const e = parse(fs.readFileSync("backend/.env"));
if (e.DB_HOST !== "127.0.0.1" || e.DB_PORT !== "13306")
  throw Error("Wrong target");
for (const action of ["migrate", "seed", "taxonomy", "cms"])
  execFileSync(process.execPath, ["scripts/db.mjs", action], {
    stdio: "inherit",
  });
