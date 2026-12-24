import { reviewSchema } from "./markdown";
import https from "node:https";
import { lookup } from "node:dns/promises";
import ip from "ipaddr.js";
import { z } from "zod";
import { Row, fail, id } from "./editorial";
const str = z.string().max(250);
export const options = z.strictObject({
  review: reviewSchema.optional(),
  identifier: z.string().max(1000).default(""),
  revision: str.default(""),
  file: str.default(""),
  split: str.default("train"),
  config: str.default("default"),
  sheet: str.default(""),
  limit: z.number().int().min(1).max(1000).default(25),
  bytes: z.number().int().min(1024).max(5000000).default(5000000),
  language_id: id.optional(),
  content_type_id: id.optional(),
  category_id: id.optional(),
  threshold: z.number().min(0).max(1).default(0.55),
  purpose: z
    .enum([
      "corpus",
      "research",
      "benchmark",
      "reference",
      "evaluation",
      "classification",
    ])
    .default("research"),
  storage: z.boolean().default(false),
  ml: z.boolean().default(false),
  path: str.default(""),
  pageParam: str.default(""),
  pages: z.number().int().min(1).max(5).default(1),
  query: z.record(z.string().regex(/^[\w-]+$/), str).default({}),
  formats: z
    .array(z.string().regex(/^[a-z]+$/))
    .max(12)
    .default([]),
  checksum: z
    .string()
    .regex(/^([a-f0-9]{64})?$/)
    .default(""),
});
export function safeName(name: string) {
  if (
    !/^[^\\/:*?"<>|\p{Cc}]{1,200}\.(csv|xlsx?|jsonl?|md|txt|pdf)$/iu.test(name)
  )
    fail("Select a supported dataset file");
  return name;
}
function reject(message: string, status = 422) {
  return Object.assign(new Error(message), { status });
}
export async function getRemote(
  url: string,
  headers: Record<string, string>,
  cap: number,
  redirect = 0,
): Promise<any> {
  const u = new URL(url);
  if (
    u.protocol !== "https:" ||
    u.username ||
    u.password ||
    u.port ||
    redirect > 3
  )
    fail("Unapproved destination");
  const ips = await lookup(u.hostname, { all: true, family: 4 });
  if (!ips.length || ips.some((x) => ip.parse(x.address).range() !== "unicast"))
    fail("Blocked network");
  const res = await new Promise<any>((resolve, rejectRequest) => {
    const req = https.get(
      u,
      {
        headers: { "User-Agent": "CRS-dataset-reader", ...headers },
        agent: false,
        family: 4,
        lookup: (_h, _o, cb) => cb(null, ips[0].address, 4),
        signal: AbortSignal.timeout(12000),
      },
      resolve,
    );
    req.on("error", () => rejectRequest(reject("Remote request failed", 502)));
  });
  const status = res.statusCode;
  if (status === 304) {
    res.resume();
    return { unchanged: true };
  }
  if (status !== 200) {
    res.resume();
    if ([301, 302, 303, 307, 308].includes(status) && res.headers.location) {
      const next = new URL(res.headers.location, u);
      if (
        ![
          "storage.googleapis.com",
          "raw.githubusercontent.com",
          "cdn-lfs.huggingface.co",
          "cas-bridge.xethub.hf.co",
          "huggingface.co",
        ].includes(next.hostname)
      )
        fail("Redirect blocked");
      return getRemote(next.href, {}, cap, redirect + 1);
    }
    if (status === 429 || res.headers["x-ratelimit-remaining"] === "0")
      fail("Rate limited. Check provider reset window.", 429);
    fail(
      [401, 403].includes(status)
        ? "Authentication required or access restricted"
        : "Provider returned " + status,
      502,
    );
  }
  const parts: Buffer[] = [];
  let total = 0;
  for await (const chunk of res) {
    total += chunk.length;
    if (total > cap) fail("Download exceeds configured limit");
    parts.push(chunk);
  }
  const bytes = Buffer.concat(parts);
  if (
    headers.Authorization &&
    bytes.includes(headers.Authorization.split(" ").pop()!)
  )
    fail("Unsafe provider response");
  return {
    bytes,
    headers: res.headers,
    json: () => JSON.parse(bytes.toString()),
  };
}
export async function remote(
  c: Row,
  download = false,
  transport = getRemote,
): Promise<Row> {
  const o = options.parse(JSON.parse(c.configuration_json)),
    type = c.connector_type;
  const key = c.credential_reference,
    secret = key && process.env["INGEST_" + type.toUpperCase() + "_" + key];
  if (key && !secret) fail("Configure provider secret on backend");
  const h: Record<string, string> = secret
    ? { Authorization: "Bearer " + secret }
    : {};
  const read = async (url: string) => {
    try {
      return await transport(url, h, o.bytes);
    } catch (e: any) {
      if (e.status) throw e;
      fail("Provider request failed or timed out", 502);
    }
  };
  const json = async (url: string) => (await read(url)).json();
  const file = o.file,
    enc = encodeURIComponent,
    path = file.split("/").map(enc).join("/");
  if (file.split("/").some((x) => [".", ".."].includes(x)))
    fail("Invalid path");
  const name = file ? safeName(file.split("/").pop()!) : "";
  const repo = o.identifier
    .replace(
      /^https:\/\/(github\.com\/|huggingface\.co\/datasets\/|www\.kaggle\.com\/datasets\/)/,
      "",
    )
    .split("?")[0];
  if (
    ["github", "huggingface", "kaggle"].includes(type) &&
    !/^([\w-][\w.-]*\/)?[\w-][\w.-]*$/.test(repo)
  )
    fail("Expected owner/dataset");
  if ([".", ".."].includes(o.revision)) fail("Invalid revision");
  if ((type === "github" || type === "kaggle") && !repo.includes("/"))
    fail("Expected owner and repository");
  if (type === "github") {
    const base = "https://api.github.com/repos/" + repo;
    if (
      download &&
      name &&
      !secret &&
      /^[0-9a-f]{40}$/.test(o.revision) &&
      /\.md$/i.test(name)
    ) {
      const url =
        "https://raw.githubusercontent.com/" +
        repo +
        "/" +
        o.revision +
        "/" +
        path;
      return {
        name,
        revision: o.revision,
        url,
        bytes: (await read(url)).bytes,
      };
    }
    const r = await json(base),
      revision = (
        await json(base + "/commits/" + enc(o.revision || r.default_branch))
      ).sha;
    if (!/^[0-9a-f]{40}$/.test(revision)) fail("Invalid revision");
    if (!download) {
      const tree = await json(base + "/git/trees/" + revision + "?recursive=1");
      return {
        name: r.full_name,
        branch: o.revision || r.default_branch,
        notices: tree.tree
          .filter((x: Row) =>
            /(^|\/)(licen[cs]e|notice|copyright|copying)(\.|$)/i.test(x.path),
          )
          .map((x: Row) => x.path),
        license: r.license?.spdx_id || "unknown",
        revision,
        description: r.description,
        truncated: tree.truncated,
        files: tree.tree
          .filter(
            (x: Row) =>
              x.type === "blob" &&
              x.mode !== "120000" &&
              /\.(csv|xlsx?|jsonl?|md|pdf|txt)$/i.test(x.path),
          )
          .map(({ path, size }: Row) => ({ path, size })),
      };
    }
    if (!name) fail("Choose file");
    const url =
      "https://raw.githubusercontent.com/" + repo + "/" + revision + "/" + path;
    // Use the provider's authenticated raw media endpoint at the resolved commit.
    h.Accept = "application/vnd.github.raw+json";
    const raw = await read(base + "/contents/" + path + "?ref=" + revision);
    if (
      raw.bytes
        .subarray(0, 42)
        .toString()
        .startsWith("version https://git-lfs.github.com/")
    )
      fail("Git LFS pointer. Choose a directly available file.");
    return { name, revision, url, bytes: raw.bytes };
  }
  if (type === "huggingface") {
    const r = await json(
      "https://huggingface.co/api/datasets/" +
        repo +
        (o.revision ? "/revision/" + enc(o.revision) : ""),
    );
    const base = "https://datasets-server.huggingface.co/";
    if (!download)
      return {
        name: r.id,
        revision: r.sha,
        license: r.cardData?.license || "unknown",
        configs: r.cardData?.configs,
        splits: (await json(base + "splits?dataset=" + enc(repo))).splits,
        files: r.siblings.map((i: Row) => ({ path: i.rfilename })),
      };
    if (file)
      return {
        name,
        revision: r.sha,
        bytes: (
          await read(
            "https://huggingface.co/datasets/" +
              repo +
              "/resolve/" +
              r.sha +
              "/" +
              path,
          )
        ).bytes,
      };
    if (o.revision) fail("Choose a specific file for pinned revisions");
    const rows: Row[] = [];
    for (let offset = 0; offset < o.limit; offset += 100) {
      const page = await json(
        base +
          "rows?" +
          new URLSearchParams({
            dataset: repo,
            split: o.split,
            config: o.config,
            offset: String(offset),
            length: String(Math.min(100, o.limit - offset)),
          }),
      );
      rows.push(...page.rows.map((x: Row) => x.row));
      if (page.rows.length < 100) break;
    }
    return {
      name: "rows.json",
      revision: r.sha,
      bytes: Buffer.from(JSON.stringify(rows)),
    };
  }
  if (type === "kaggle") {
    if (!secret)
      fail("Configure INGEST_KAGGLE_<reference> with a Kaggle API token");
    const base = "https://api.kaggle.com/v1/datasets/";
    if (o.revision && !/^\d+$/.test(o.revision)) fail("Use numeric version");
    const r = await json(base + "view/" + repo),
      revision = String(o.revision || r.currentVersionNumber);
    const query = "?datasetVersionNumber=" + enc(revision);
    if (!download) {
      const listing = await json(base + "list/" + repo + query);
      return {
        name: r.title,
        revision,
        license: r.licenseName || r.licenses?.[0]?.name || "unknown",
        files: listing.datasetFiles || listing.files || [],
      };
    }
    if (!name) fail("Choose file");
    const { bytes } = await read(
      base + "download/" + repo + "/" + path + query,
    );
    return {
      name,
      revision,
      bytes,
      archive:
        bytes.subarray(0, 2).toString() === "PK" && !name.endsWith(".xlsx"),
    };
  }
  if (type === "local") return { name: "Local upload" };
  const u = new URL(o.identifier);
  if (
    u.search ||
    u.hash ||
    !(process.env.INGEST_ENDPOINTS || "").split(",").includes(u.href) ||
    (secret && process.env["INGEST_ENDPOINT_" + key] !== u.href)
  )
    fail("Endpoint requires exact server approval");
  if (type === "rss") {
    if (download && c.validators) Object.assign(h, JSON.parse(c.validators));
    const r = await read(u.href);
    if (r.unchanged) return r;
    return {
      name: "feed.xml",
      bytes: r.bytes,
      validators: {
        "If-None-Match": r.headers.etag,
        "If-Modified-Since": r.headers["last-modified"],
      },
    };
  }
  const rows: any[] = [];
  for (const [k, v] of Object.entries(o.query)) u.searchParams.set(k, v);
  for (let n = 1; n <= o.pages; n++) {
    if (o.pageParam) u.searchParams.set(o.pageParam, String(n));
    let data = await json(u.href);
    if (o.path)
      for (const k of o.path.split("."))
        data = Object.hasOwn(data, k) ? data[k] : null;
    if (!Array.isArray(data)) fail("Select JSON array path");
    rows.push(...data.slice(0, o.limit - rows.length));
    if (!o.pageParam || !data.length || rows.length >= o.limit) break;
  }
  return { name: "response.json", bytes: Buffer.from(JSON.stringify(rows)) };
}
