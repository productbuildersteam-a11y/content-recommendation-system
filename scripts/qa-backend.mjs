import { prepareQA } from "./qa-guard.mjs";
import { pathToFileURL } from "node:url";
import path from "node:path";
const checked = await prepareQA();
process.chdir("backend");
Object.assign(process.env, checked);
await import(pathToFileURL(path.resolve("dist/server.js")).href);
