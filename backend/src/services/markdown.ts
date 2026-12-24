import { z } from "zod";
import { createHash } from "node:crypto";
import { fail } from "./editorial";

const label = z.string().trim().max(150);
export const reviewSchema = z.strictObject({
  repo: z.string().regex(/^[\w.-]+\/[\w.-]+$/),
  revision: z.string().regex(/^[a-f0-9]{40}$/),
  path: z.string().max(250).regex(/\.md$/i),
  digest: z.string().regex(/^[a-f0-9]{64}$/),
  title: label.min(2),
  category: label.min(1),
  subcategory: label,
  interests: label,
  professions: label,
  tags: label,
  author: label.min(1),
  license: z.enum(["MIT", "URL only"]),
  anchor: z.string().min(4).max(400),
  body: z.string().trim().max(12000),
});
export function reviewedRow(input: unknown, bytes: Buffer) {
  const r = reviewSchema.parse(input);
  if (createHash("sha256").update(bytes).digest("hex") !== r.digest)
    fail("File changed. Review this revision again.");
  const text = bytes.toString("utf8");
  const link = r.license === "URL only";
  if (!text.includes(link ? "(" + r.anchor + ")" : r.anchor))
    fail("Review reference not found in source");
  if (
    link
      ? !/^https:\/\/[a-z0-9.-]+\/[\w./-]*$/i.test(r.anchor) || !!r.body
      : r.body.length < 100
  )
    fail("Check reviewed body or link");
  const source =
    "https://github.com/" +
    r.repo +
    "/blob/" +
    r.revision +
    "/" +
    r.path.split("/").map(encodeURIComponent).join("/");
  const canonical_url = link
    ? r.anchor.replace(/\/$/, "")
    : "https://github.com/" +
      r.repo +
      "/blob/HEAD/" +
      r.path.split("/").map(encodeURIComponent).join("/");
  return {
    title: r.title,
    content: r.body,
    excerpt: r.body.split("\n")[0].slice(0, 260),
    source_url: link ? r.anchor : source,
    canonical_url,
    external_id:
      "github:" +
      createHash("sha256")
        .update(link ? canonical_url : r.repo.toLowerCase() + "/" + r.path)
        .digest("hex"),
    author_name: r.author,
    language: "English",
    content_type: link ? "Tool and Resource" : "Guide",
    category: r.category,
    subcategory: r.subcategory,
    interests: r.interests,
    professions: r.professions,
    tags: r.tags,
  };
}
