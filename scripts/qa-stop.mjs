import { checkDatabase, qa } from "./qa-guard.mjs";
import { readFileSync } from "node:fs";
import { parse } from "dotenv";
import mysql from "mysql2/promise";
const password = parse(readFileSync(qa + "/database/.env")).MIGRATION_PASSWORD;
await checkDatabase(password);
const db = await mysql.createConnection({
  host: "127.0.0.1",
  port: 13306,
  user: "root",
  password,
});
try {
  await db.query("SHUTDOWN");
} finally {
  await db.end();
}
