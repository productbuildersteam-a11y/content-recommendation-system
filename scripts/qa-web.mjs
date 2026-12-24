import { enterQA } from "./qa-guard.mjs";
import assert from "node:assert/strict";
const name = process.argv[2];
assert(["frontend", "admin"].includes(name));
await enterQA();

process.env.PORT = name === "admin" ? "13001" : "13000";
process.env.NEXT_PUBLIC_API_URL = "http://localhost:15000/api/v1";
await import("./start.mjs");
