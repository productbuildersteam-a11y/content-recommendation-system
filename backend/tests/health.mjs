import test from "node:test";
import assert from "node:assert/strict";
import { parse } from "dotenv";
import { readFileSync } from "node:fs";
import { enterQA } from "../../scripts/qa-guard.mjs";
await enterQA();
const env = (dir) => parse(readFileSync(dir + "/.env"));
const api = env("frontend").NEXT_PUBLIC_API_URL;
for (const path of ["health", "health/database", "health/ml", "status"]) {
  test(path, async () => {
    const res = await fetch(api + "/" + path, {
      signal: AbortSignal.timeout(9000),
    });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).success, true);
  });
}
for (const dir of ["admin", "frontend"])
  test(dir, async () => {
    const res = await fetch("http://localhost:" + env(dir).PORT);
    assert.equal(res.status, 200);
    assert.match(
      await res.text(),
      dir === "admin" ? /Welcome back/ : /Fieldnote/,
    );
  });
