import mysql from "mysql2/promise";
import { env as e } from "../config/env";
export const pool = mysql.createPool({
  host: e.DB_HOST,
  port: e.DB_PORT,
  user: e.DB_USER,
  password: e.DB_PASSWORD,
  database: e.DB_NAME,
  connectTimeout: 2500,
  connectionLimit: 5,
  waitForConnections: false,
});
export async function database() {
  await pool.query({
    sql:
      process.env.CMS_RECOVERED_CATEGORIES === "1"
        ? "SELECT id FROM tbl_content_categories_recovered LIMIT 1"
        : "SELECT id FROM tbl_content_categories LIMIT 1",
    timeout: 2500,
  });
  return true;
}
export async function ml() {
  const response = await fetch(new URL("/health", e.ML_SERVICE_URL), {
    signal: AbortSignal.timeout(3000),
    redirect: "error",
  });
  return response.ok && (await response.json()).status === "ok";
}
