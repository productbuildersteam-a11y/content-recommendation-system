import { app } from "./app";
import { pool } from "./services/health";
import { env } from "./config/env";
import { publishDue } from "./services/editorial";
import { tick } from "./services/ingestion";
const imports = setInterval(
  () => void tick().catch(() => console.warn("Import worker unavailable")),
  2000,
);
let working = false;
const timer = setInterval(async () => {
  if (working) return;
  working = true;
  try {
    await publishDue();
  } catch {
    console.warn("Scheduler temporarily unavailable");
  } finally {
    working = false;
  }
}, 15000);
const server = app.listen(env.PORT, "localhost", () =>
  console.log("API listening", env.PORT),
);
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, () => {
    setTimeout(() => process.exit(1), 10000).unref();
    clearInterval(timer);
    clearInterval(imports);
    server.close(async () => {
      await pool.end();
      process.exit(0);
    });
  });
