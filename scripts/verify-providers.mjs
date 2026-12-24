import { enterQA } from "./qa-guard.mjs";
import { createRequire } from "node:module";
await enterQA();
process.chdir("backend");
const require = createRequire(import.meta.url);
const { remote } = require("../.qa-13306/backend/dist/services/providers");
const { ml } = require("../.qa-13306/backend/dist/services/ingestion");
const nasa = "https://www.nasa.gov/feed/";
process.env.INGEST_ENDPOINTS = nasa;
try {
  const f = await remote({
    connector_type: "rss",
    configuration_json: JSON.stringify({ identifier: nasa }),
  });
  const parsed = await ml("data/preview", {
    name: f.name,
    data: f.bytes.toString("base64"),
    limit: 3,
  });
  if (!parsed.rows.length || !parsed.rows[0].title)
    throw Error("Feed missing title");
  console.log(
    "NASA RSS",
    parsed.rows.length,
    "titles and metadata",
    Object.keys(f.validators).length,
  );
} catch (e) {
  console.log("NASA feed", e.message);
  process.exitCode = 1;
}
for (const [identifier, file] of [
  ["Adi8885/financial-qa-dataset", "financial_qna_with_metadata.csv"],
  ["Lsilotto/FinRAG-QA", "Dataset.xlsx"],
  ["preetham789/finance-rag", "data/test_sets/eval_set_v2.jsonl"],
  ["cornell-movie-review-data/rotten_tomatoes", ""],
]) {
  try {
    const c = {
      connector_type: file ? "github" : "huggingface",
      configuration_json: JSON.stringify({ identifier, file, limit: 3 }),
    };
    const m = await remote(c);
    console.log(identifier, m.revision, m.license, m.files.length);
    const f = await remote(c, true);
    const p = await ml("data/preview", {
      data: f.bytes.toString("base64"),
      name: f.name,
      limit: 1000,
    });
    console.log(f.name, p.rows.length, p.truncated, p.columns.slice(0, 10));
  } catch (e) {
    console.log(identifier, e.message);
    process.exitCode = 1;
  }
}
