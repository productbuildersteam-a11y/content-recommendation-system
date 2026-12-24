import express, { ErrorRequestHandler } from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import { env } from "./config/env";
import { database, ml } from "./services/health";
export const app = express();
app.use(
  helmet(),
  morgan((tokens, req, res) =>
    [
      tokens.method(req, res),
      req.url?.split("?")[0],
      tokens.status(req, res),
    ].join(" "),
  ),
  cors({ credentials: true, origin: [env.FRONTEND_URL, env.ADMIN_URL] }),
  (req, res, next) =>
    req.path === "/api/v1/admin/media/upload" ||
    req.path === "/api/v1/admin/datasets/upload"
      ? express.json({ limit: "15mb" })(req, res, next)
      : /^\/api\/v1\/admin\/(categories|subcategories|contents)(\/|$)/.test(
            req.path,
          )
        ? express.json({ limit: "3mb" })(req, res, next)
        : express.json()(req, res, next),
);
import { admin } from "./routes/admin";
const api = express.Router();
import { publicTaxonomy } from "./routes/taxonomy";
import { publicCMS } from "./routes/cms";
api.use("/public", publicCMS);
api.use("/public", publicTaxonomy);
import { readers } from "./routes/readers";
if (Number(env.DB_PORT) !== 13306 && process.env.READER_ENABLED !== "1") {
  api.use(["/reader", "/admin/readers"], (_, res) => {
    res
      .status(503)
      .json({ success: false, message: "Reader access is disabled." });
  });
}
api.use("/reader", readers);
api.use("/admin", admin);
app.get("/", (_, res) => {
  res.json({ service: "Fieldnote API", health: "/api/v1/health" });
});
app.use("/api/v1", api);
api.get("/health", (_, res) => {
  res.json({ success: true, data: { backend: true } });
});
if (env.NODE_ENV === "development") {
  if (
    env.DB_PORT === 13306 &&
    env.DB_HOST === "127.0.0.1" &&
    process.env.QA_INSTANCE
  )
    api.get("/health/qa", (_, res) => {
      res.json({ instance: process.env.QA_INSTANCE });
    });
  for (const [name, check] of Object.entries({ database, ml })) {
    api.get("/health/" + name, async (_, res) => {
      const success = await check().catch(() => false);
      res
        .status(success ? 200 : 503)
        .json({ success, data: { [name]: success } });
    });
  }
  api.get("/status", async (_, res) => {
    const [db, ai] = await Promise.all([
      database().catch(() => false),
      ml().catch(() => false),
    ]);
    const success = db && ai;
    res
      .status(success ? 200 : 503)
      .json({ success, data: { backend: true, database: db, ml: ai } });
  });
}
app.use((_, res) => {
  res.status(404).json({ success: false, error: "Not found" });
});
const errors: ErrorRequestHandler = (err, _req, res, _next) => {
  const status = err.status === 400 ? 400 : err.status === 413 ? 413 : 500;
  res.status(status).json({
    success: false,
    error: status === 500 ? "Internal error" : "Invalid request",
  });
};
app.use(errors);
