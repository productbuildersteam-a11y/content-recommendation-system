import { randomBytes } from "node:crypto";
import { z } from "zod";
import {
  Query,
  Row,
  fail,
  joins,
  visible,
  mappingTable,
  fileBase,
  imagePath,
} from "./editorial";

const filters = z.strictObject({
  view: z
    .enum([
      "for-you",
      "popular",
      "latest",
      "following",
      "saved",
      "search",
      "category",
      "topic",
      "related",
    ])
    .default("for-you"),
  q: z.string().trim().max(120).default(""),
  id: z.coerce.number().int().positive().optional(),
  cursor: z
    .string()
    .regex(/^[a-f0-9]{48}$/)
    .optional(),
});
const snapshots = new Map<
  string,
  { scope: string; ids: number[]; until: number }
>();
const cats = mappingTable("categories");
const category =
  "SELECT x.content_id,x.category_id,g.name,g.color FROM " +
  cats +
  " x JOIN tbl_categories g ON g.id=x.category_id AND g.status=1";
const topics =
  "SELECT x.content_id,x.subcategory_id,g.name FROM tbl_content_subcategories x JOIN tbl_subcategories g ON g.id=x.subcategory_id AND g.status=1 JOIN tbl_categories parent ON parent.id=g.category_id AND parent.status=1";
const allowed =
  visible +
  " AND t.status=1 AND l.status=1 AND EXISTS (" +
  category +
  " WHERE x.content_id=c.id)";
export async function visiblePost(q: Query, id: number) {
  if (
    !(await q("SELECT c.id" + joins + " WHERE " + allowed + " AND c.id=?", id))
      .length
  )
    fail("Post unavailable", 404);
}
export async function readFeed(
  q: Query,
  viewer: Row | undefined,
  input: Row,
  slug?: string,
) {
  const { view, id, q: term, cursor } = filters.parse(input);
  const uid = viewer?.id || 0;
  if (!uid && ["following", "saved"].includes(view))
    fail("Please sign in", 401);
  const personal = view === "for-you" && !!viewer?.personalized;
  const scope = JSON.stringify([uid, view, id, term, personal]);
  const follow =
    "(EXISTS (" +
    category +
    " JOIN tbl_user_follows f ON f.category_id=x.category_id AND f.user_id=" +
    uid +
    " WHERE x.content_id=c.id) OR EXISTS (" +
    topics +
    " JOIN tbl_user_topic_follows f ON f.subcategory_id=x.subcategory_id AND f.user_id=" +
    uid +
    " WHERE x.content_id=c.id))";
  const match =
    "EXISTS (SELECT 1 FROM tbl_content_interests ci JOIN tbl_interests i ON i.id=ci.interest_id AND i.status=1 JOIN tbl_user_interests ui ON ui.interest_id=i.id WHERE ui.user_id=" +
    uid +
    " AND ci.content_id=c.id)";
  const indirect =
    "EXISTS (" +
    category +
    " JOIN tbl_interest_categories ic ON ic.category_id=x.category_id AND ic.status=1 JOIN tbl_interests i ON i.id=ic.interest_id AND i.status=1 JOIN tbl_user_interests ui ON ui.interest_id=i.id WHERE ui.user_id=" +
    uid +
    " AND x.content_id=c.id)";
  const prof =
    "EXISTS (SELECT 1 FROM tbl_content_professions cp JOIN tbl_professions p ON p.id=cp.profession_id AND p.status=1 JOIN tbl_users u ON u.profession_id=p.id WHERE u.id=" +
    uid +
    " AND cp.content_id=c.id)";
  const score = personal
    ? "(" + follow + "*8+" + match + "*4+" + prof + "*2+" + indirect + ")"
    : "0";
  let where =
    joins +
    " LEFT JOIN tbl_user_saves b ON b.content_id=c.id AND b.user_id=" +
    uid +
    " WHERE " +
    allowed;
  const args: any[] = [];
  if (slug) {
    where += " AND c.slug=?";
    args.push(slug);
  } else if (view === "saved") where += " AND b.user_id IS NOT NULL";
  else if (view === "following") where += " AND " + follow;
  else if (view === "search") {
    if (!term) fail("Enter a search term");
    where +=
      " AND (LOCATE(?,c.title)>0 OR LOCATE(?,c.excerpt)>0 OR LOCATE(?,c.plain_text)>0 OR LOCATE(?,s.name)>0 OR EXISTS (" +
      category +
      " WHERE x.content_id=c.id AND LOCATE(?,g.name)>0) OR EXISTS (" +
      topics +
      " WHERE x.content_id=c.id AND LOCATE(?,g.name)>0))";
    args.push(...Array(6).fill(term));
  } else if (view === "category" || view === "topic") {
    if (!id) fail("Choose a topic");
    where +=
      " AND EXISTS (" +
      (view === "category" ? category : topics) +
      " WHERE x.content_id=c.id AND x." +
      (view === "category" ? "category" : "subcategory") +
      "_id=?)";
    args.push(id);
  } else if (view === "related") {
    if (!id) fail("Choose a post");
    await visiblePost(q, id);
    where +=
      " AND c.id<>? AND EXISTS (" +
      category +
      " JOIN " +
      cats +
      " peer ON peer.category_id=x.category_id WHERE x.content_id=c.id AND peer.content_id=?)";
    args.push(id, id);
  }
  const until = Date.now() + 15 * 60000;
  let ids: number[],
    expires = until;
  if (cursor) {
    const snap = snapshots.get(cursor);
    if (!snap || snap.scope !== scope || snap.until < Date.now())
      fail("Feed expired. Refresh to continue.", 409);
    ids = snap.ids;
    expires = snap.until;
  } else {
    const order =
      view === "saved"
        ? "b.created_at DESC,"
        : view === "popular"
          ? "(SELECT COUNT(*) FROM tbl_user_likes k WHERE k.content_id=c.id AND k.created_at>=UTC_TIMESTAMP()-INTERVAL 7 DAY) DESC,"
          : personal
            ? score + " DESC,"
            : "";
    ids = (
      await q(
        "SELECT c.id" +
          where +
          " ORDER BY " +
          order +
          "c.published_at DESC,c.id DESC LIMIT " +
          (slug ? 1 : view === "related" ? 4 : 2000),
        ...args,
      )
    ).map((r: Row) => r.id);
  }
  const items: Row[] = [];
  while (ids.length && items.length < 10) {
    const page = ids.slice(0, 10 - items.length);
    ids = ids.slice(page.length);
    const rows = await q(
      "SELECT c.id,c.title,c.slug,c.excerpt,c.content_format,c.source_url,c.author_name,c.reading_time,c.thumbnail_media_id,c.metadata,DATE_FORMAT(c.published_at,'%Y-%m-%dT%H:%i:%sZ') published_at,s.name source,s.attribution_text,t.name type,t.slug kind,b.user_id IS NOT NULL saved,(SELECT COUNT(*) FROM tbl_user_likes k WHERE k.content_id=c.id) likes,EXISTS(SELECT 1 FROM tbl_user_likes k WHERE k.content_id=c.id AND k.user_id=" +
        uid +
        ") liked," +
        score +
        " relevance" +
        (slug ? ",c.content" : "") +
        where +
        " AND c.id IN (?) ORDER BY FIELD(c.id,?)",
      ...args,
      page,
      page,
    );
    items.push(...rows);
  }
  if (slug && !items.length) fail("Post unavailable", 404);
  if (items.length) {
    const keys = items.map((x) => x.id);
    const categories = await q(
      category + " WHERE x.content_id IN (?) ORDER BY x.is_primary DESC,x.id",
      keys,
    );
    const subs = await q(topics + " WHERE x.content_id IN (?)", keys);
    const files = await q(
      "SELECT x.content_id,m.id,m.file_type,m.alt_text FROM tbl_content_media x JOIN tbl_media_library m ON m.id=x.media_id WHERE x.content_id IN (?) ORDER BY x.sort_order",
      keys,
    );
    const mediaBase = fileBase + "/api/v1/public/media/";
    for (const r of items) {
      r.categories = categories.filter((x: Row) => x.content_id === r.id);
      r.topics = subs.filter((x: Row) => x.content_id === r.id);
      r.files = files
        .filter((x: Row) => x.content_id === r.id)
        .map((x: Row) => ({ ...x, url: mediaBase + x.id + "/file" }));
      r.thumbnail = r.thumbnail_media_id
        ? mediaBase + r.thumbnail_media_id + "/file"
        : null;
      r.metadata =
        typeof r.metadata === "string"
          ? JSON.parse(r.metadata)
          : r.metadata || {};
      if (slug) r.content = r.content.replaceAll(imagePath, mediaBase);
      if (r.content_format === "external_link") {
        r.content = "";
        r.excerpt = "";
        r.metadata = {};
        r.files = [];
        r.thumbnail = null;
      }
      r.reason =
        r.relevance >= 8
          ? "You follow this topic"
          : r.relevance >= 4
            ? "Matches your interests"
            : r.relevance >= 2
              ? "Matches your profession"
              : r.relevance
                ? "Related to your interests"
                : "";
    }
  }
  let next = null;
  if (ids.length) {
    for (const [key, s] of snapshots)
      if (s.until < Date.now()) snapshots.delete(key);
    if (snapshots.size >= 500) snapshots.delete(snapshots.keys().next().value!);
    next = randomBytes(24).toString("hex");
    snapshots.set(next, { scope, ids, until: expires });
  }
  return slug ? items[0] : { items, next, personalized: personal };
}
